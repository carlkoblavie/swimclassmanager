import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'

/**
 * What a fold did and what blocked it. Counts are keyed by table (whole rows
 * that changed owner) or `table.column` (a reference re-pointed at a target
 * row); `problems` collects every reason the caller must refuse.
 */
export type FoldTally = {
  moved: Record<string, number>
  deduplicated: Record<string, number>
  problems: string[]
}

export type FoldOptions = {
  /**
   * What to do when one enrolment has progress on both stages. `refuse`
   * (default) records a problem; `combine` keeps the target's row with the
   * two rows' progress combined and drops the from-stage's row.
   */
  progressClash?: 'refuse' | 'combine'
}

/** A table whose rows are about to be deleted, and who must not still point at them. */
export type DoomedRows = {
  table: string
  ids: number[]
  /** What the message calls one of these rows, e.g. "level". */
  noun: string
  /** Referencing tables to ignore: their rows go with the doomed rows on purpose. */
  skip?: string[]
}

type ProgressRow = {
  id: number
  enrollment_id: number
  status: string
  started_at: string | null
  completed_at: string | null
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

function earliest(a: string | null, b: string | null) {
  if (a === null) return b
  if (b === null) return a
  return String(a) <= String(b) ? a : b
}

function latest(a: string | null, b: string | null) {
  if (a === null) return b
  if (b === null) return a
  return String(a) >= String(b) ? a : b
}

/**
 * Folds one level stage into another: everything the from-stage owns or that
 * points at it (skills and drills, their class/lesson/activity uses, learner
 * progress, instructors, scheduled classes, prerequisites, activities) ends
 * up on the target stage, duplicates folded into the target's matching row.
 * The from-stage itself is left for the caller to delete.
 *
 * Shared by `LevelMergeService` (stages of merged-away levels onto the
 * cohort level's same-named stages) and `CurriculumStageMergeService` (two
 * stages of one level made one). Runs inside the caller's transaction and
 * never throws for a blocked row: it records a problem in the tally so the
 * caller can refuse with every reason at once.
 */
export default class LevelStageFoldService {
  async fold(
    trx: QueryClientContract,
    fromStageId: number,
    targetStageId: number,
    tally: FoldTally,
    opts: FoldOptions = {}
  ) {
    await this.moveStageContent(trx, tally, fromStageId, targetStageId)
    await this.moveStageReferences(trx, tally, fromStageId, targetStageId, opts)
  }

  /**
   * Walks every foreign key in the schema that points at a doomed table, and
   * returns a problem for each referencing column still naming a doomed row.
   * Deleting would otherwise cascade or null such a row away silently.
   */
  async leftoverReferences(trx: QueryClientContract, doomed: DoomedRows[]): Promise<string[]> {
    const problems: string[] = []
    const tables = await trx.rawQuery(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%'"
    )
    for (const { name: table } of tables as { name: string }[]) {
      const keys = await trx.rawQuery(`pragma foreign_key_list(\`${table}\`)`)
      for (const key of keys as { table: string; from: string }[]) {
        const target = doomed.find((entry) => entry.table === key.table)
        if (!target || target.ids.length === 0 || target.skip?.includes(table)) continue

        const [row] = await trx.from(table).whereIn(key.from, target.ids).count('* as total')
        const total = Number(row.total)
        if (total > 0) {
          problems.push(
            `${table}.${key.from}: ${total} row(s) still point at a merged-away ${target.noun} and could not be moved.`
          )
        }
      }
    }
    return problems
  }

  /**
   * Skills of a from-stage: a skill the target stage already has (same name)
   * is folded into the target's (drills matched the same way), the rest move.
   */
  private async moveStageContent(
    trx: QueryClientContract,
    tally: FoldTally,
    fromStageId: number,
    targetStageId: number
  ) {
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
        count(tally.moved, 'level_stage_skills', 1)
        continue
      }

      const activities = await trx
        .from('level_stage_activities')
        .where('level_stage_skill_id', skill.id)
      for (const activity of activities) {
        await this.foldActivity(trx, tally, activity, match.id)
      }

      count(
        tally.moved,
        'class_skills.level_stage_skill_id',
        affected(
          await trx
            .from('class_skills')
            .where('level_stage_skill_id', skill.id)
            .update({ level_stage_skill_id: match.id })
        )
      )
      count(
        tally.moved,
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
        count(tally.deduplicated, 'level_stage_skills', 1)
      }
    }
  }

  private async foldActivity(
    trx: QueryClientContract,
    tally: FoldTally,
    activity: { id: number; name: string },
    targetSkillId: number
  ) {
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
      count(tally.moved, 'level_stage_activities', 1)
      return
    }

    const clashes = await trx
      .from('lesson_activities as mine')
      .join('lesson_activities as theirs', 'theirs.class_lesson_id', 'mine.class_lesson_id')
      .where('mine.level_stage_activity_id', activity.id)
      .where('theirs.level_stage_activity_id', match.id)
      .select('mine.class_lesson_id as class_lesson_id')
    if (clashes.length > 0) {
      tally.problems.push(
        `Drill "${activity.name}" (${activity.id}) and its duplicate (${match.id}) are both on lesson(s) ${clashes
          .map((row) => row.class_lesson_id)
          .join(', ')}.`
      )
      return
    }

    count(
      tally.moved,
      'lesson_activities.level_stage_activity_id',
      affected(
        await trx
          .from('lesson_activities')
          .where('level_stage_activity_id', activity.id)
          .update({ level_stage_activity_id: match.id })
      )
    )
    count(
      tally.moved,
      'school_activities.level_stage_activity_id',
      affected(
        await trx
          .from('school_activities')
          .where('level_stage_activity_id', activity.id)
          .update({ level_stage_activity_id: match.id })
      )
    )
    await trx.from('level_stage_activities').where('id', activity.id).delete()
    count(tally.deduplicated, 'level_stage_activities', 1)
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
  private async moveStageReferences(
    trx: QueryClientContract,
    tally: FoldTally,
    fromStageId: number,
    targetStageId: number,
    opts: FoldOptions
  ) {
    await this.moveProgress(trx, tally, fromStageId, targetStageId, opts)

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
        count(tally.deduplicated, 'stage_instructors', 1)
      } else {
        await trx
          .from('stage_instructors')
          .where('id', instructor.id)
          .update({ level_stage_id: targetStageId })
        count(tally.moved, 'stage_instructors', 1)
      }
    }

    for (const [table, column] of [
      ['swimming_classes', 'level_stage_id'],
      ['swimming_classes', 'prerequisite_stage_id'],
      ['school_activities', 'level_stage_id'],
    ]) {
      count(
        tally.moved,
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

  private async moveProgress(
    trx: QueryClientContract,
    tally: FoldTally,
    fromStageId: number,
    targetStageId: number,
    opts: FoldOptions
  ) {
    const clashes = (await trx
      .from('enrollment_stages as mine')
      .join('enrollment_stages as theirs', 'theirs.enrollment_id', 'mine.enrollment_id')
      .where('mine.level_stage_id', fromStageId)
      .where('theirs.level_stage_id', targetStageId)
      .select('mine.enrollment_id as enrollment_id')) as { enrollment_id: number }[]

    if (clashes.length > 0 && opts.progressClash !== 'combine') {
      tally.problems.push(
        `Enrolment(s) ${clashes.map((row) => row.enrollment_id).join(', ')} already have progress on both stage ${fromStageId} and stage ${targetStageId}.`
      )
      return
    }

    for (const { enrollment_id: enrollmentId } of clashes) {
      await this.combineProgress(trx, enrollmentId, fromStageId, targetStageId)
      count(tally.deduplicated, 'enrollment_stages', 1)
    }

    count(
      tally.moved,
      'enrollment_stages',
      affected(
        await trx
          .from('enrollment_stages')
          .where('level_stage_id', fromStageId)
          .update({ level_stage_id: targetStageId })
      )
    )
  }

  /**
   * One enrolment has progress on both stages: the target's row takes the
   * combined progress (completed only when both were; upcoming only when
   * both were; otherwise current, unless another stage is already current)
   * and the from-stage's row is dropped.
   */
  private async combineProgress(
    trx: QueryClientContract,
    enrollmentId: number,
    fromStageId: number,
    targetStageId: number
  ) {
    const rows = (await trx
      .from('enrollment_stages')
      .where('enrollment_id', enrollmentId)
      .select(
        'id',
        'enrollment_id',
        'level_stage_id',
        'status',
        'started_at',
        'completed_at'
      )) as (ProgressRow & {
      level_stage_id: number
    })[]
    const mine = rows.find((row) => row.level_stage_id === fromStageId)!
    const theirs = rows.find((row) => row.level_stage_id === targetStageId)!
    const otherCurrent = rows.some(
      (row) =>
        row.level_stage_id !== fromStageId &&
        row.level_stage_id !== targetStageId &&
        row.status === EnrollmentStageStatus.CURRENT
    )

    let status: string
    if (mine.status === theirs.status) {
      status = theirs.status
    } else if (
      mine.status === EnrollmentStageStatus.CURRENT ||
      theirs.status === EnrollmentStageStatus.CURRENT
    ) {
      status = EnrollmentStageStatus.CURRENT
    } else {
      // One completed, one upcoming.
      status = otherCurrent ? EnrollmentStageStatus.COMPLETED : EnrollmentStageStatus.CURRENT
    }

    await trx
      .from('enrollment_stages')
      .where('id', theirs.id)
      .update({
        status,
        started_at: earliest(theirs.started_at, mine.started_at),
        completed_at:
          status === EnrollmentStageStatus.COMPLETED
            ? latest(theirs.completed_at, mine.completed_at)
            : null,
      })
    await trx.from('enrollment_stages').where('id', mine.id).delete()
  }
}
