import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import LevelMergeException from '#exceptions/level_merge_exception'

export type MergeOptions = {
  /** New name for the merged (target) level. Left as it is when omitted. */
  rename?: string
  /** Do the whole merge, report it, then roll everything back. */
  dryRun?: boolean
}

export type MergeSummary = {
  intoLevelId: number
  /** The merged level's name after the merge. */
  levelName: string
  /** The merged level's capacity: the sum of all capacities, null if any was null. */
  capacity: number | null
  /** The merged-away levels, deleted once nothing referenced them. */
  deletedLevelIds: number[]
  /**
   * Rows re-pointed, keyed by table (whole rows that changed owner, e.g.
   * `enrollments`, `level_stage_skills`) or `table.column` (a reference
   * re-pointed at a target row, e.g. `class_skills.level_stage_skill_id`).
   */
  moved: Record<string, number>
  /** Duplicate rows dropped after their references moved to the target's matching row. */
  deduplicated: Record<string, number>
}

type LevelRow = {
  id: number
  program_id: number
  name: string
  capacity: number | null
  curriculum_id: number | null
}

type StageRow = { id: number; level_id: number; name: string }

type ClassRow = {
  id: number
  school_id: number
  term_id: number | null
  curriculum_class_id: number
  code: string
  weekday: number | null
  start_time: string | null
  location: string | null
  cancelled_at: string | null
}

type Run = {
  trx: QueryClientContract
  summary: MergeSummary
  problems: string[]
}

function nowTimestamp() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function normalise(name: string) {
  return name.trim().toLowerCase()
}

/** Lucid hands back the affected-row count as a number or a one-item array. */
function affected(result: unknown): number {
  return Number(Array.isArray(result) ? (result[0] ?? 0) : (result ?? 0))
}

function count(record: Record<string, number>, key: string, by: number) {
  if (by > 0) {
    record[key] = (record[key] ?? 0) + by
  }
}

/**
 * Merges plan-variant levels into one cohort level: everything that pointed
 * at the from-levels (or their stages, skills and drills) is moved onto the
 * target level and its same-named stages, then the from-levels are deleted.
 *
 * - Stages are matched by name (case-insensitive, trimmed). A from-stage with
 *   no same-named target stage refuses the merge.
 * - Stage content (skills, drills, instructors) that duplicates the target's
 *   is folded in: its uses are re-pointed at the target's row and the
 *   duplicate dropped. Anything new moves across.
 * - A scheduled class that duplicates a target class (same school, cycle and
 *   curriculum class) is folded into it, lessons and placed learners
 *   included, unless the two run at different times.
 * - Plans keep their rows, fees and legacy level ids; only their level
 *   changes, so the website's old level ids still buy the same plan.
 * - School settings: the target's own row wins; otherwise the from-level's
 *   row moves across.
 * - The target's capacity becomes the sum of all capacities (null if any
 *   was null). `rename` renames it.
 *
 * One transaction: if anything blocks the merge (a learner who would hold two
 * enrolments in the merged level for one year, a reference that can't move),
 * it throws a `LevelMergeException` listing every problem and nothing changes.
 * A final check walks every foreign key in the schema, so a reference this
 * service doesn't know about refuses the merge instead of being cascaded away.
 */
export default class LevelMergeService {
  async merge(
    intoLevelId: number,
    fromLevelIds: number[],
    opts: MergeOptions = {}
  ): Promise<MergeSummary> {
    const trx = await db.transaction()
    try {
      const summary = await this.run(trx, intoLevelId, fromLevelIds, opts)
      if (opts.dryRun) {
        await trx.rollback()
      } else {
        await trx.commit()
      }
      return summary
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  private async run(
    trx: QueryClientContract,
    intoLevelId: number,
    fromLevelIds: number[],
    opts: MergeOptions
  ): Promise<MergeSummary> {
    const { into, from } = await this.loadLevels(trx, intoLevelId, fromLevelIds)
    const stageMap = await this.mapStages(trx, into, from)
    await this.refuseDoubleEnrolments(trx, into, from)

    const capacities = [into, ...from].map((level) => level.capacity)
    const capacity = capacities.some((value) => value === null)
      ? null
      : capacities.reduce<number>((total, value) => total + Number(value), 0)
    const levelName = opts.rename?.trim() || into.name

    const run: Run = {
      trx,
      problems: [],
      summary: {
        intoLevelId: into.id,
        levelName,
        capacity,
        deletedLevelIds: [],
        moved: {},
        deduplicated: {},
      },
    }
    const fromIds = from.map((level) => level.id)

    for (const [fromStageId, targetStageId] of stageMap) {
      await this.moveStageContent(run, fromStageId, targetStageId)
      await this.moveStageReferences(run, fromStageId, targetStageId)
    }
    await this.moveClasses(run, into, fromIds)
    await this.moveLevelReferences(run, into, fromIds)

    await trx
      .from('levels')
      .where('id', into.id)
      .update({ name: levelName, capacity, updated_at: nowTimestamp() })

    if (run.problems.length === 0) {
      await this.refuseLeftoverReferences(run, fromIds, [...stageMap.keys()])
    }
    if (run.problems.length > 0) {
      throw new LevelMergeException(run.problems)
    }

    const stagesDeleted = affected(
      await trx.from('level_stages').whereIn('level_id', fromIds).delete()
    )
    count(run.summary.deduplicated, 'level_stages', stagesDeleted)
    await trx.from('levels').whereIn('id', fromIds).delete()
    run.summary.deletedLevelIds = fromIds

    return run.summary
  }

  private async loadLevels(trx: QueryClientContract, intoLevelId: number, fromLevelIds: number[]) {
    const problems: string[] = []
    const fromIds = [...new Set(fromLevelIds)]
    if (fromIds.length === 0) {
      problems.push('Name at least one level to merge in.')
    }
    if (fromIds.includes(intoLevelId)) {
      problems.push(`Level ${intoLevelId} cannot be merged into itself.`)
    }

    const columns = ['id', 'program_id', 'name', 'capacity', 'curriculum_id']
    const into = (await trx.from('levels').select(columns).where('id', intoLevelId).first()) as
      | LevelRow
      | undefined
    if (!into) {
      problems.push(`Level ${intoLevelId} (the level to merge into) does not exist.`)
    }

    const otherIds = fromIds.filter((id) => id !== intoLevelId)
    const from = (await trx
      .from('levels')
      .select(columns)
      .whereIn('id', otherIds)
      .orderBy('id')) as LevelRow[]
    const missing = otherIds.filter((id) => !from.some((level) => level.id === id))
    if (missing.length > 0) {
      problems.push(`Level(s) ${missing.join(', ')} do not exist.`)
    }

    if (into) {
      for (const level of from) {
        if (level.program_id !== into.program_id) {
          problems.push(
            `Level "${level.name}" (${level.id}) is in another program from "${into.name}" (${into.id}).`
          )
        }
        if (
          level.curriculum_id !== null &&
          into.curriculum_id !== null &&
          level.curriculum_id !== into.curriculum_id
        ) {
          problems.push(
            `Level "${level.name}" (${level.id}) follows a different curriculum from "${into.name}" (${into.id}).`
          )
        }
      }
    }

    if (problems.length > 0 || !into) {
      throw new LevelMergeException(problems)
    }
    return { into, from }
  }

  /** from-stage id → target stage id, by name. Refuses when a from-stage has no match. */
  private async mapStages(trx: QueryClientContract, into: LevelRow, from: LevelRow[]) {
    const problems: string[] = []
    const targetStages = (await trx
      .from('level_stages')
      .select('id', 'level_id', 'name')
      .where('level_id', into.id)
      .orderBy('position')) as StageRow[]
    const targetByName = new Map<string, number>()
    for (const stage of targetStages) {
      const key = normalise(stage.name)
      if (targetByName.has(key)) {
        problems.push(`"${into.name}" (${into.id}) has two stages named "${stage.name}".`)
      }
      targetByName.set(key, stage.id)
    }

    const map = new Map<number, number>()
    for (const level of from) {
      const stages = (await trx
        .from('level_stages')
        .select('id', 'level_id', 'name')
        .where('level_id', level.id)
        .orderBy('position')) as StageRow[]
      for (const stage of stages) {
        const target = targetByName.get(normalise(stage.name))
        if (target === undefined) {
          problems.push(
            `Stage "${stage.name.trim()}" of "${level.name}" (${level.id}) has no stage of that name in "${into.name}" (${into.id}).`
          )
          continue
        }
        map.set(stage.id, target)
      }
    }

    if (problems.length > 0) {
      throw new LevelMergeException(problems)
    }
    return map
  }

  private async refuseDoubleEnrolments(trx: QueryClientContract, into: LevelRow, from: LevelRow[]) {
    const rows = await trx
      .from('enrollments')
      .join('learners', 'learners.id', 'enrollments.learner_id')
      .join('swim_years', 'swim_years.id', 'enrollments.swim_year_id')
      .whereIn('enrollments.level_id', [into.id, ...from.map((level) => level.id)])
      .groupBy('enrollments.learner_id', 'enrollments.swim_year_id')
      .havingRaw('count(*) > 1')
      .select(
        'enrollments.learner_id as learner_id',
        'learners.first_name as first_name',
        'learners.last_name as last_name',
        'swim_years.name as swim_year'
      )
      .orderBy('enrollments.learner_id')

    if (rows.length > 0) {
      throw new LevelMergeException(
        rows.map(
          (row) =>
            `${`${row.first_name} ${row.last_name}`.trim()} (learner ${row.learner_id}) would have two enrolments in "${into.name}" for ${row.swim_year}.`
        )
      )
    }
  }

  /**
   * Skills of a from-stage: a skill the target stage already has (same name)
   * is folded into the target's (drills matched the same way), the rest move.
   */
  private async moveStageContent(run: Run, fromStageId: number, targetStageId: number) {
    const { trx, summary } = run
    const skills = await trx.from('level_stage_skills').where('level_stage_id', fromStageId)

    for (const skill of skills) {
      const match = await this.findByName(
        trx,
        'level_stage_skills',
        'level_stage_id',
        targetStageId,
        skill.name
      )
      if (!match) {
        await trx
          .from('level_stage_skills')
          .where('id', skill.id)
          .update({ level_stage_id: targetStageId })
        count(summary.moved, 'level_stage_skills', 1)
        continue
      }

      const activities = await trx
        .from('level_stage_activities')
        .where('level_stage_skill_id', skill.id)
      for (const activity of activities) {
        await this.foldActivity(run, activity, match.id)
      }

      count(
        summary.moved,
        'class_skills.level_stage_skill_id',
        affected(
          await trx
            .from('class_skills')
            .where('level_stage_skill_id', skill.id)
            .update({ level_stage_skill_id: match.id })
        )
      )
      count(
        summary.moved,
        'school_activities.level_stage_skill_id',
        affected(
          await trx
            .from('school_activities')
            .where('level_stage_skill_id', skill.id)
            .update({ level_stage_skill_id: match.id })
        )
      )
      const remaining = await trx
        .from('level_stage_activities')
        .where('level_stage_skill_id', skill.id)
        .count('* as total')
      if (Number(remaining[0].total) === 0) {
        await trx.from('level_stage_skills').where('id', skill.id).delete()
        count(summary.deduplicated, 'level_stage_skills', 1)
      }
    }
  }

  private async foldActivity(
    run: Run,
    activity: { id: number; name: string },
    targetSkillId: number
  ) {
    const { trx, summary } = run
    const match = await this.findByName(
      trx,
      'level_stage_activities',
      'level_stage_skill_id',
      targetSkillId,
      activity.name
    )
    if (!match) {
      await trx
        .from('level_stage_activities')
        .where('id', activity.id)
        .update({ level_stage_skill_id: targetSkillId })
      count(summary.moved, 'level_stage_activities', 1)
      return
    }

    const clashes = await trx
      .from('lesson_activities as mine')
      .join('lesson_activities as theirs', 'theirs.class_lesson_id', 'mine.class_lesson_id')
      .where('mine.level_stage_activity_id', activity.id)
      .where('theirs.level_stage_activity_id', match.id)
      .select('mine.class_lesson_id as class_lesson_id')
    if (clashes.length > 0) {
      run.problems.push(
        `Drill "${activity.name}" (${activity.id}) and its duplicate (${match.id}) are both on lesson(s) ${clashes
          .map((row) => row.class_lesson_id)
          .join(', ')}.`
      )
      return
    }

    count(
      summary.moved,
      'lesson_activities.level_stage_activity_id',
      affected(
        await trx
          .from('lesson_activities')
          .where('level_stage_activity_id', activity.id)
          .update({ level_stage_activity_id: match.id })
      )
    )
    count(
      summary.moved,
      'school_activities.level_stage_activity_id',
      affected(
        await trx
          .from('school_activities')
          .where('level_stage_activity_id', activity.id)
          .update({ level_stage_activity_id: match.id })
      )
    )
    await trx.from('level_stage_activities').where('id', activity.id).delete()
    count(summary.deduplicated, 'level_stage_activities', 1)
  }

  private async findByName(
    trx: QueryClientContract,
    table: string,
    parentColumn: string,
    parentId: number,
    name: string
  ): Promise<{ id: number } | null> {
    const rows = await trx
      .from(table)
      .select('id', 'name')
      .where(parentColumn, parentId)
      .orderBy('id')
    return rows.find((row) => normalise(row.name) === normalise(name)) ?? null
  }

  /** Everything else that points at a from-stage: progress, instructors, classes, activities. */
  private async moveStageReferences(run: Run, fromStageId: number, targetStageId: number) {
    const { trx, summary } = run

    const clashes = await trx
      .from('enrollment_stages as mine')
      .join('enrollment_stages as theirs', 'theirs.enrollment_id', 'mine.enrollment_id')
      .where('mine.level_stage_id', fromStageId)
      .where('theirs.level_stage_id', targetStageId)
      .select('mine.enrollment_id as enrollment_id')
    if (clashes.length > 0) {
      run.problems.push(
        `Enrolment(s) ${clashes.map((row) => row.enrollment_id).join(', ')} already have progress on both stage ${fromStageId} and stage ${targetStageId}.`
      )
    } else {
      count(
        summary.moved,
        'enrollment_stages',
        affected(
          await trx
            .from('enrollment_stages')
            .where('level_stage_id', fromStageId)
            .update({ level_stage_id: targetStageId })
        )
      )
    }

    const instructors = await trx.from('stage_instructors').where('level_stage_id', fromStageId)
    for (const instructor of instructors) {
      const duplicate = await trx
        .from('stage_instructors')
        .where('school_id', instructor.school_id)
        .where('level_stage_id', targetStageId)
        .where((query) => {
          if (instructor.membership_id !== null) {
            query.where('membership_id', instructor.membership_id)
          } else {
            query.where('invitation_id', instructor.invitation_id)
          }
        })
        .first()
      if (duplicate) {
        await trx.from('stage_instructors').where('id', instructor.id).delete()
        count(summary.deduplicated, 'stage_instructors', 1)
      } else {
        await trx
          .from('stage_instructors')
          .where('id', instructor.id)
          .update({ level_stage_id: targetStageId })
        count(summary.moved, 'stage_instructors', 1)
      }
    }

    for (const [table, column] of [
      ['swimming_classes', 'level_stage_id'],
      ['swimming_classes', 'prerequisite_stage_id'],
      ['school_activities', 'level_stage_id'],
    ]) {
      count(
        summary.moved,
        `${table}.${column}`,
        affected(
          await trx
            .from(table)
            .where(column, fromStageId)
            .update({ [column]: targetStageId })
        )
      )
    }
  }

  /**
   * Moves the from-levels' scheduled classes onto the target. A live class
   * that duplicates one already on the target (same school, cycle and
   * curriculum class — the pairing the database keeps unique) is folded into
   * it instead: its lessons, placed learners and skills move across and the
   * duplicate is deleted.
   */
  private async moveClasses(run: Run, into: LevelRow, fromIds: number[]) {
    const { trx, summary } = run
    const classes = (await trx
      .from('swimming_classes')
      .whereIn('level_id', fromIds)
      .orderBy('id')) as ClassRow[]

    for (const swimmingClass of classes) {
      const keeper =
        swimmingClass.cancelled_at === null && swimmingClass.term_id !== null
          ? ((await trx
              .from('swimming_classes')
              .where('level_id', into.id)
              .where('school_id', swimmingClass.school_id)
              .where('term_id', swimmingClass.term_id)
              .where('curriculum_class_id', swimmingClass.curriculum_class_id)
              .whereNull('cancelled_at')
              .first()) as ClassRow | undefined)
          : undefined

      if (!keeper) {
        await trx
          .from('swimming_classes')
          .where('id', swimmingClass.id)
          .update({ level_id: into.id })
        count(summary.moved, 'swimming_classes', 1)
        continue
      }

      await this.foldClass(run, swimmingClass, keeper)
    }
  }

  private async foldClass(run: Run, duplicate: ClassRow, keeper: ClassRow) {
    const { trx, summary } = run
    const unscheduled = (row: ClassRow) => row.weekday === null && row.start_time === null
    const sameSlot =
      duplicate.weekday === keeper.weekday && duplicate.start_time === keeper.start_time
    if (!unscheduled(duplicate) && !unscheduled(keeper) && !sameSlot) {
      run.problems.push(
        `Class ${duplicate.code} (${duplicate.id}) duplicates ${keeper.code} (${keeper.id}) but runs at a different time; fold or cancel one first.`
      )
      return
    }

    const dateClashes = await trx
      .from('class_lessons as mine')
      .join('class_lessons as theirs', 'theirs.date', 'mine.date')
      .where('mine.swimming_class_id', duplicate.id)
      .where('theirs.swimming_class_id', keeper.id)
      .select('mine.date as date')
    if (dateClashes.length > 0) {
      run.problems.push(
        `Class ${duplicate.code} (${duplicate.id}) and ${keeper.code} (${keeper.id}) both have a lesson on ${dateClashes
          .map((row) => String(row.date))
          .join(', ')}.`
      )
      return
    }

    // The keeper takes the duplicate's slot when it has none of its own.
    if (unscheduled(keeper) && !unscheduled(duplicate)) {
      await trx
        .from('swimming_classes')
        .where('id', keeper.id)
        .update({
          weekday: duplicate.weekday,
          start_time: duplicate.start_time,
          location: keeper.location ?? duplicate.location,
        })
    }

    count(
      summary.moved,
      'class_lessons',
      affected(
        await trx
          .from('class_lessons')
          .where('swimming_class_id', duplicate.id)
          .update({ swimming_class_id: keeper.id })
      )
    )
    count(
      summary.moved,
      'enrollments.swimming_class_id',
      affected(
        await trx
          .from('enrollments')
          .where('swimming_class_id', duplicate.id)
          .update({ swimming_class_id: keeper.id })
      )
    )

    const skills = await trx.from('class_skills').where('swimming_class_id', duplicate.id)
    for (const skill of skills) {
      const existing = await trx
        .from('class_skills')
        .where('swimming_class_id', keeper.id)
        .where('skill_bank_skill_id', skill.skill_bank_skill_id)
        .first()
      if (existing) {
        await trx.from('class_skills').where('id', skill.id).delete()
        count(summary.deduplicated, 'class_skills', 1)
      } else {
        await trx
          .from('class_skills')
          .where('id', skill.id)
          .update({ swimming_class_id: keeper.id })
        count(summary.moved, 'class_skills', 1)
      }
    }

    await trx.from('swimming_classes').where('id', duplicate.id).delete()
    count(summary.deduplicated, 'swimming_classes', 1)
  }

  /** Enrolments, purchase items, plans, school settings and activities that name a from-level. */
  private async moveLevelReferences(run: Run, into: LevelRow, fromIds: number[]) {
    const { trx, summary } = run

    for (const table of ['enrollments', 'purchase_items', 'plans', 'school_activities']) {
      count(
        summary.moved,
        table,
        affected(await trx.from(table).whereIn('level_id', fromIds).update({ level_id: into.id }))
      )
    }

    const settings = await trx
      .from('school_level_settings')
      .whereIn('level_id', fromIds)
      .orderBy('id')
    for (const setting of settings) {
      const existing = await trx
        .from('school_level_settings')
        .where('school_id', setting.school_id)
        .where('level_id', into.id)
        .first()
      if (existing) {
        await trx.from('school_level_settings').where('id', setting.id).delete()
        count(summary.deduplicated, 'school_level_settings', 1)
      } else {
        await trx
          .from('school_level_settings')
          .where('id', setting.id)
          .update({ level_id: into.id })
        count(summary.moved, 'school_level_settings', 1)
      }
    }
  }

  /**
   * Walks every foreign key in the schema that points at `levels` or
   * `level_stages`, and refuses if any row still names a from-level or
   * from-stage (other than the from-stages themselves, which are deleted).
   * Deleting would otherwise cascade or null such a row away silently.
   */
  private async refuseLeftoverReferences(run: Run, fromIds: number[], fromStageIds: number[]) {
    const { trx } = run
    const tables = await trx.rawQuery(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%'"
    )
    for (const { name: table } of tables as { name: string }[]) {
      const keys = await trx.rawQuery(`pragma foreign_key_list(\`${table}\`)`)
      for (const key of keys as { table: string; from: string }[]) {
        let ids: number[]
        if (key.table === 'levels') {
          if (table === 'level_stages') continue
          ids = fromIds
        } else if (key.table === 'level_stages') {
          ids = fromStageIds
        } else {
          continue
        }
        if (ids.length === 0) continue

        const [row] = await trx.from(table).whereIn(key.from, ids).count('* as total')
        const total = Number(row.total)
        if (total > 0) {
          run.problems.push(
            `${table}.${key.from}: ${total} row(s) still point at a merged-away ${
              key.table === 'levels' ? 'level' : 'stage'
            } and could not be moved.`
          )
        }
      }
    }
  }
}
