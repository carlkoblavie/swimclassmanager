import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import CurriculumStageClass from '#models/curriculum_stage_class'
import PositionService from '#services/position_service'
import CurriculumClassMoveException from '#exceptions/curriculum_class_move_exception'

export type MoveOptions = {
  /**
   * The curriculum (id or name) whose placement moves, when the class is
   * placed in more than one curriculum. Not needed otherwise.
   */
  from?: number | string
  /** Do the whole move, report it, then roll everything back. */
  dryRun?: boolean
}

export type MovedClass = {
  id: number
  code: string
  termId: number | null
  lessons: number
  fromLevelId: number
  toLevelId: number
  fromStageId: number
  toStageId: number
  /**
   * Legacy links into the old stage that followed the class: re-pointed at
   * the new stage's same-named skill/drill, or cleared when not needed.
   */
  skillLinks: { repointed: number; cleared: number }
  drillLinks: { repointed: number; cleared: number }
}

/** One legacy stage link on a moving class, and what it becomes. */
type LinkFix = {
  classId: number
  kind: 'skill' | 'drill'
  table: 'class_skills' | 'lesson_activities'
  id: number
  column: 'level_stage_skill_id' | 'level_stage_activity_id'
  /** The target stage's same-named row, or null to clear the link. */
  to: number | null
}

export type MoveSummary = {
  curriculumClass: { id: number; name: string }
  placementId: number
  from: { curriculumId: number; curriculumName: string; stageId: number; stageName: string }
  to: {
    curriculumId: number
    curriculumName: string
    stageId: number
    stageName: string
    position: number
  }
  /** Scheduled classes moved onto the target curriculum's level, lessons kept. */
  movedClasses: MovedClass[]
  /**
   * Scheduled classes of this curriculum class on a level that does not
   * follow the source curriculum. Left where they are.
   */
  untouchedClasses: { id: number; code: string; levelId: number }[]
}

export type RepairedLink = {
  placementId: number
  curriculumClassId: number
  className: string
  stageId: number
  stageName: string
  fromCurriculumId: number
  toCurriculumId: number
}

type CurriculumRow = { id: number; organisation_id: number; name: string }
type StageRow = { id: number; curriculum_id: number; name: string; position: number }
type PlacementRow = {
  id: number
  curriculum_id: number
  curriculum_stage_id: number
  curriculum_class_id: number
  position: number
}
type LevelRow = { id: number; name: string; curriculum_id: number | null }
type ClassRow = {
  id: number
  school_id: number
  level_id: number
  level_stage_id: number
  prerequisite_stage_id: number | null
  term_id: number | null
  curriculum_class_id: number
  code: string
  cancelled_at: string | null
}

function nowTimestamp() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function normalise(name: string) {
  return name.trim().toLowerCase()
}

function tally(fixes: LinkFix[], classId: number, kind: LinkFix['kind']) {
  const mine = fixes.filter((fix) => fix.classId === classId && fix.kind === kind)
  return {
    repointed: mine.filter((fix) => fix.to !== null).length,
    cleared: mine.filter((fix) => fix.to === null).length,
  }
}

/** A whole number given as a number or a string of digits, else null. */
function asId(ref: number | string): number | null {
  if (typeof ref === 'number') return Number.isInteger(ref) ? ref : null
  return /^\d+$/.test(ref.trim()) ? Number(ref.trim()) : null
}

/**
 * Moves a library class from one curriculum's stage to another curriculum's
 * stage, and its scheduled classes with it.
 *
 * In one transaction:
 * - its placement (`curriculum_stage_classes` row) moves to the target
 *   curriculum's named stage, appended after the classes already there; the
 *   stage it left is renumbered to close the gap;
 * - every scheduled class of it on a level that follows the source
 *   curriculum moves to the level that follows the target curriculum, onto
 *   that level's stage of the same name. Lessons stay with their class.
 *
 * Enrolments, plans and everything else are left alone. It refuses, changing
 * nothing, when a child is placed on a class that would move, when the target
 * level or stage can't be found, or when a unique index would be broken.
 *
 * `repairLinks` fixes placements whose `curriculum_id` disagrees with their
 * stage's curriculum (the stage wins).
 */
export default class CurriculumClassMoveService {
  async move(
    classRef: number | string,
    curriculumRef: number | string,
    stageName: string,
    opts: MoveOptions = {}
  ): Promise<MoveSummary> {
    return this.inTransaction(opts.dryRun, (trx) =>
      this.runMove(trx, classRef, curriculumRef, stageName, opts)
    )
  }

  async repairLinks(opts: { dryRun?: boolean } = {}): Promise<RepairedLink[]> {
    return this.inTransaction(opts.dryRun, (trx) => this.runRepair(trx))
  }

  private async inTransaction<T>(
    dryRun: boolean | undefined,
    work: (trx: TransactionClientContract) => Promise<T>
  ): Promise<T> {
    const trx = await db.transaction()
    try {
      const result = await work(trx)
      if (dryRun) {
        await trx.rollback()
      } else {
        await trx.commit()
      }
      return result
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  private async runMove(
    trx: TransactionClientContract,
    classRef: number | string,
    curriculumRef: number | string,
    stageName: string,
    opts: MoveOptions
  ): Promise<MoveSummary> {
    const curriculumClass = await this.findClass(trx, classRef)
    const target = await this.findCurriculum(trx, curriculumRef, curriculumClass.organisation_id)
    const targetStage = await this.findStage(trx, target, stageName)
    const placement = await this.findPlacement(trx, curriculumClass, target, opts.from)
    const sourceStage = (await trx
      .from('curriculum_stages')
      .where('id', placement.curriculum_stage_id)
      .firstOrFail()) as StageRow
    const source = (await trx
      .from('curricula')
      .where('id', placement.curriculum_id)
      .firstOrFail()) as CurriculumRow

    const problems: string[] = []
    const plan = await this.planClasses(trx, curriculumClass, source, target, targetStage, problems)
    if (problems.length > 0) {
      throw new CurriculumClassMoveException(problems)
    }

    const positions = new PositionService()
    let position = placement.position
    if (placement.curriculum_stage_id !== targetStage.id) {
      const last = await trx
        .from('curriculum_stage_classes')
        .where('curriculum_stage_id', targetStage.id)
        .max('position as top')
        .first()
      position = Number(last?.top ?? 0) + 1
      await trx.from('curriculum_stage_classes').where('id', placement.id).update({
        curriculum_id: target.id,
        curriculum_stage_id: targetStage.id,
        position,
        updated_at: nowTimestamp(),
      })
      await positions.compact(
        CurriculumStageClass.query().where('curriculumStageId', sourceStage.id),
        trx
      )
    }

    for (const moved of plan.moving) {
      await trx.from('swimming_classes').where('id', moved.id).update({
        level_id: moved.toLevelId,
        level_stage_id: moved.toStageId,
        updated_at: nowTimestamp(),
      })
    }
    for (const fix of plan.fixes) {
      await trx
        .from(fix.table)
        .where('id', fix.id)
        .update({ [fix.column]: fix.to, updated_at: nowTimestamp() })
    }

    return {
      curriculumClass: { id: curriculumClass.id, name: curriculumClass.name },
      placementId: placement.id,
      from: {
        curriculumId: source.id,
        curriculumName: source.name,
        stageId: sourceStage.id,
        stageName: sourceStage.name,
      },
      to: {
        curriculumId: target.id,
        curriculumName: target.name,
        stageId: targetStage.id,
        stageName: targetStage.name,
        position,
      },
      movedClasses: plan.moving,
      untouchedClasses: plan.untouched,
    }
  }

  private async findClass(trx: TransactionClientContract, ref: number | string) {
    const id = asId(ref)
    const rows = (await (id !== null
      ? trx.from('curriculum_classes').where('id', id)
      : trx.from('curriculum_classes').where('name', String(ref).trim()))) as {
      id: number
      organisation_id: number
      name: string
    }[]
    if (rows.length === 0) {
      throw new CurriculumClassMoveException([`No library class "${ref}".`])
    }
    if (rows.length > 1) {
      throw new CurriculumClassMoveException([
        `More than one library class is called "${ref}" (ids ${rows.map((row) => row.id).join(', ')}); use the id.`,
      ])
    }
    return rows[0]
  }

  private async findCurriculum(
    trx: TransactionClientContract,
    ref: number | string,
    organisationId: number
  ): Promise<CurriculumRow> {
    const id = asId(ref)
    const query = trx.from('curricula').where('organisation_id', organisationId)
    const row = (await (
      id !== null ? query.where('id', id) : query.where('name', String(ref).trim())
    ).first()) as CurriculumRow | null
    if (!row) {
      throw new CurriculumClassMoveException([
        `No curriculum "${ref}" in the class's organisation.`,
      ])
    }
    return row
  }

  private async findStage(
    trx: TransactionClientContract,
    curriculum: CurriculumRow,
    stageName: string
  ): Promise<StageRow> {
    const stages = (await trx
      .from('curriculum_stages')
      .where('curriculum_id', curriculum.id)
      .orderBy('position')) as StageRow[]
    const matches = stages.filter((stage) => normalise(stage.name) === normalise(stageName))
    if (matches.length === 0) {
      throw new CurriculumClassMoveException([
        `Curriculum "${curriculum.name}" has no stage called "${stageName}" (it has: ${
          stages.map((stage) => stage.name).join(', ') || 'none'
        }).`,
      ])
    }
    if (matches.length > 1) {
      throw new CurriculumClassMoveException([
        `Curriculum "${curriculum.name}" has ${matches.length} stages called "${stageName}".`,
      ])
    }
    return matches[0]
  }

  /** The placement that moves. Refuses an ambiguous or inconsistent one. */
  private async findPlacement(
    trx: TransactionClientContract,
    curriculumClass: { id: number; organisation_id: number; name: string },
    target: CurriculumRow,
    fromRef: number | string | undefined
  ): Promise<PlacementRow> {
    const placements = (await trx
      .from('curriculum_stage_classes')
      .where('curriculum_class_id', curriculumClass.id)
      .orderBy('id')) as PlacementRow[]
    if (placements.length === 0) {
      throw new CurriculumClassMoveException([
        `"${curriculumClass.name}" is not placed in any curriculum stage.`,
      ])
    }

    let placement: PlacementRow | undefined
    if (fromRef !== undefined) {
      const from = await this.findCurriculum(trx, fromRef, curriculumClass.organisation_id)
      placement = placements.find((row) => row.curriculum_id === from.id)
      if (!placement) {
        throw new CurriculumClassMoveException([
          `"${curriculumClass.name}" is not placed in curriculum "${from.name}".`,
        ])
      }
    } else if (placements.length === 1) {
      placement = placements[0]
    } else {
      throw new CurriculumClassMoveException([
        `"${curriculumClass.name}" is placed in ${placements.length} curricula (ids ${placements
          .map((row) => row.curriculum_id)
          .join(', ')}); say which one with --from.`,
      ])
    }

    const stage = (await trx
      .from('curriculum_stages')
      .where('id', placement.curriculum_stage_id)
      .firstOrFail()) as StageRow
    if (stage.curriculum_id !== placement.curriculum_id) {
      throw new CurriculumClassMoveException([
        `Placement ${placement.id} of "${curriculumClass.name}" says curriculum ${placement.curriculum_id} but its stage "${stage.name}" belongs to curriculum ${stage.curriculum_id}; run curriculum:repair-links first.`,
      ])
    }

    const clash = placements.find(
      (row) => row.id !== placement.id && row.curriculum_id === target.id
    )
    if (clash) {
      throw new CurriculumClassMoveException([
        `"${curriculumClass.name}" is already placed in "${target.name}" (placement ${clash.id}); a class can be in a curriculum only once.`,
      ])
    }
    return placement
  }

  /**
   * Which scheduled classes move, and where. Pushes a problem for each one
   * that can't: a child placed on it, no target level/stage, a clash with an
   * existing class, or a reference into the old level that would dangle.
   */
  private async planClasses(
    trx: TransactionClientContract,
    curriculumClass: { id: number; name: string },
    source: CurriculumRow,
    target: CurriculumRow,
    targetStage: StageRow,
    problems: string[]
  ) {
    const classes = (await trx
      .from('swimming_classes')
      .where('curriculum_class_id', curriculumClass.id)
      .orderBy('id')) as ClassRow[]
    const levels = (await trx
      .from('levels')
      .select('id', 'name', 'curriculum_id')
      .whereIn('id', [...new Set(classes.map((row) => row.level_id))])) as LevelRow[]
    const levelOf = new Map(levels.map((level) => [level.id, level]))

    const moving: MovedClass[] = []
    const fixes: LinkFix[] = []
    const untouched: MoveSummary['untouchedClasses'] = []
    const toMove = classes.filter((row) => {
      if (levelOf.get(row.level_id)?.curriculum_id === source.id) return true
      untouched.push({ id: row.id, code: row.code, levelId: row.level_id })
      return false
    })
    if (toMove.length === 0 || source.id === target.id) {
      // Within one curriculum the classes stay on their level; only their stage changes.
      if (source.id === target.id) {
        await this.planSameLevelStage(trx, toMove, targetStage, moving, problems, fixes)
      }
      return { moving, untouched, fixes }
    }

    const targetLevels = (await trx
      .from('levels')
      .select('id', 'name', 'curriculum_id')
      .where('curriculum_id', target.id)
      .orderBy('id')) as LevelRow[]
    if (targetLevels.length === 0) {
      problems.push(
        `No level follows curriculum "${target.name}", so the ${toMove.length} scheduled class(es) of "${curriculumClass.name}" have nowhere to go.`
      )
      return { moving, untouched, fixes }
    }
    if (targetLevels.length > 1) {
      problems.push(
        `${targetLevels.length} levels follow curriculum "${target.name}" (${targetLevels
          .map((level) => `${level.name} (${level.id})`)
          .join(', ')}); merge them first.`
      )
      return { moving, untouched, fixes }
    }
    const targetLevel = targetLevels[0]
    const levelStage = await this.levelStageNamed(trx, targetLevel, targetStage.name, problems)
    if (!levelStage) return { moving, untouched, fixes }

    for (const row of toMove) {
      await this.checkClass(trx, row, targetLevel.id, levelStage.id, problems, fixes)
      moving.push(await this.movedEntry(trx, row, targetLevel.id, levelStage.id, fixes))
    }
    return { moving, untouched, fixes }
  }

  private async planSameLevelStage(
    trx: TransactionClientContract,
    toMove: ClassRow[],
    targetStage: StageRow,
    moving: MovedClass[],
    problems: string[],
    fixes: LinkFix[]
  ) {
    for (const row of toMove) {
      const level = (await trx
        .from('levels')
        .select('id', 'name', 'curriculum_id')
        .where('id', row.level_id)
        .firstOrFail()) as LevelRow
      const levelStage = await this.levelStageNamed(trx, level, targetStage.name, problems)
      if (!levelStage) continue
      if (levelStage.id === row.level_stage_id) continue
      await this.checkClass(trx, row, level.id, levelStage.id, problems, fixes)
      moving.push(await this.movedEntry(trx, row, level.id, levelStage.id, fixes))
    }
  }

  private async levelStageNamed(
    trx: TransactionClientContract,
    level: LevelRow,
    name: string,
    problems: string[]
  ) {
    const stages = (await trx
      .from('level_stages')
      .select('id', 'name')
      .where('level_id', level.id)
      .orderBy('position')) as { id: number; name: string }[]
    const matches = stages.filter((stage) => normalise(stage.name) === normalise(name))
    if (matches.length !== 1) {
      problems.push(
        matches.length === 0
          ? `Level "${level.name}" (${level.id}) has no stage called "${name}".`
          : `Level "${level.name}" (${level.id}) has ${matches.length} stages called "${name}".`
      )
      return null
    }
    return matches[0]
  }

  private async checkClass(
    trx: TransactionClientContract,
    row: ClassRow,
    toLevelId: number,
    toStageId: number,
    problems: string[],
    fixes: LinkFix[]
  ) {
    const label = `Class ${row.code} (${row.id})`

    const enrolled = await trx
      .from('enrollments')
      .where('swimming_class_id', row.id)
      .select('id')
      .orderBy('id')
    if (enrolled.length > 0) {
      problems.push(
        `${label} has ${enrolled.length} child(ren) placed on it (enrolment ${enrolled
          .map((enrolment) => enrolment.id)
          .join(', ')}); move them off it first.`
      )
    }

    // The database keeps (school, cycle, level, curriculum class) unique among
    // live classes. SQLite treats a NULL cycle as distinct, so only a real one can clash.
    if (row.cancelled_at === null && row.term_id !== null && toLevelId !== row.level_id) {
      const clash = await trx
        .from('swimming_classes')
        .where('school_id', row.school_id)
        .where('term_id', row.term_id)
        .where('level_id', toLevelId)
        .where('curriculum_class_id', row.curriculum_class_id)
        .whereNull('cancelled_at')
        .whereNot('id', row.id)
        .first()
      if (clash) {
        problems.push(
          `${label} would duplicate class ${clash.code} (${clash.id}) already on the target level for that cycle.`
        )
      }
    }

    if (row.prerequisite_stage_id !== null) {
      const prerequisite = await trx
        .from('level_stages')
        .where('id', row.prerequisite_stage_id)
        .first()
      if (prerequisite && prerequisite.level_id !== toLevelId) {
        problems.push(
          `${label} has prerequisite stage ${prerequisite.id} on another level; clear it first.`
        )
      }
    }

    // Legacy stage-skill links follow the class: re-pointed at the target
    // stage's same-named skill, or cleared when the row stands without them.
    const skills = (await trx
      .from('class_skills')
      .join('level_stage_skills', 'level_stage_skills.id', 'class_skills.level_stage_skill_id')
      .where('class_skills.swimming_class_id', row.id)
      .whereNot('level_stage_skills.level_stage_id', toStageId)
      .select(
        'class_skills.id as id',
        'class_skills.skill_bank_skill_id as bankSkillId',
        'level_stage_skills.name as name'
      )
      .orderBy('class_skills.id')) as { id: number; bankSkillId: number | null; name: string }[]
    for (const skill of skills) {
      const match = await this.stageSkillNamed(trx, toStageId, skill.name)
      if (match || skill.bankSkillId !== null) {
        fixes.push({
          classId: row.id,
          kind: 'skill',
          table: 'class_skills',
          id: skill.id,
          column: 'level_stage_skill_id',
          to: match?.id ?? null,
        })
      } else {
        problems.push(
          `${label}: class skill ${skill.id} ("${skill.name}") comes from its current stage, the new stage has no skill of that name, and it has no skill-bank skill to fall back on.`
        )
      }
    }

    const drills = (await trx
      .from('lesson_activities')
      .join('class_lessons', 'class_lessons.id', 'lesson_activities.class_lesson_id')
      .join(
        'level_stage_activities',
        'level_stage_activities.id',
        'lesson_activities.level_stage_activity_id'
      )
      .join(
        'level_stage_skills',
        'level_stage_skills.id',
        'level_stage_activities.level_stage_skill_id'
      )
      .where('class_lessons.swimming_class_id', row.id)
      .whereNot('level_stage_skills.level_stage_id', toStageId)
      .select(
        'lesson_activities.id as id',
        'lesson_activities.class_lesson_id as lessonId',
        'lesson_activities.school_activity_id as schoolActivityId',
        'level_stage_activities.name as name',
        'level_stage_skills.name as skillName'
      )
      .orderBy('lesson_activities.id')) as {
      id: number
      lessonId: number
      schoolActivityId: number | null
      name: string
      skillName: string
    }[]
    for (const drill of drills) {
      const skill = await this.stageSkillNamed(trx, toStageId, drill.skillName)
      const activities = skill
        ? ((await trx
            .from('level_stage_activities')
            .where('level_stage_skill_id', skill.id)
            .select('id', 'name')
            .orderBy('id')) as { id: number; name: string }[])
        : []
      const match = activities.find(
        (activity) => normalise(activity.name) === normalise(drill.name)
      )
      // Without a same-named drill, a lesson activity that shows its
      // activity-bank item doesn't need the stage drill link.
      if (match || drill.schoolActivityId !== null) {
        fixes.push({
          classId: row.id,
          kind: 'drill',
          table: 'lesson_activities',
          id: drill.id,
          column: 'level_stage_activity_id',
          to: match?.id ?? null,
        })
      } else {
        problems.push(
          `${label}: lesson ${drill.lessonId} drill ${drill.id} ("${drill.skillName}" / "${drill.name}") comes from its current stage and the new stage has no drill of that name.`
        )
      }
    }
  }

  private async stageSkillNamed(trx: TransactionClientContract, stageId: number, name: string) {
    const rows = (await trx
      .from('level_stage_skills')
      .where('level_stage_id', stageId)
      .select('id', 'name')
      .orderBy('id')) as { id: number; name: string }[]
    return rows.find((row) => normalise(row.name) === normalise(name)) ?? null
  }

  private async movedEntry(
    trx: TransactionClientContract,
    row: ClassRow,
    toLevelId: number,
    toStageId: number,
    fixes: LinkFix[]
  ): Promise<MovedClass> {
    const [lessons] = await trx
      .from('class_lessons')
      .where('swimming_class_id', row.id)
      .count('* as total')
    return {
      id: row.id,
      code: row.code,
      termId: row.term_id,
      lessons: Number(lessons.total),
      fromLevelId: row.level_id,
      toLevelId,
      fromStageId: row.level_stage_id,
      toStageId,
      skillLinks: tally(fixes, row.id, 'skill'),
      drillLinks: tally(fixes, row.id, 'drill'),
    }
  }

  private async runRepair(trx: TransactionClientContract): Promise<RepairedLink[]> {
    const rows = (await trx
      .from('curriculum_stage_classes as placement')
      .join('curriculum_stages as stage', 'stage.id', 'placement.curriculum_stage_id')
      .join('curriculum_classes as class', 'class.id', 'placement.curriculum_class_id')
      .whereColumn('placement.curriculum_id', '<>', 'stage.curriculum_id')
      .select(
        'placement.id as placementId',
        'placement.curriculum_class_id as curriculumClassId',
        'class.name as className',
        'stage.id as stageId',
        'stage.name as stageName',
        'placement.curriculum_id as fromCurriculumId',
        'stage.curriculum_id as toCurriculumId'
      )
      .orderBy('placement.id')) as RepairedLink[]

    const problems: string[] = []
    for (const row of rows) {
      const clash = await trx
        .from('curriculum_stage_classes')
        .where('curriculum_id', row.toCurriculumId)
        .where('curriculum_class_id', row.curriculumClassId)
        .whereNot('id', row.placementId)
        .first()
      const twin = rows.find(
        (other) =>
          other.placementId !== row.placementId &&
          other.toCurriculumId === row.toCurriculumId &&
          other.curriculumClassId === row.curriculumClassId
      )
      if (clash || twin) {
        problems.push(
          `Placement ${row.placementId} ("${row.className}") would become a second placement of the class in curriculum ${row.toCurriculumId} (also placement ${(clash?.id ?? twin?.placementId) as number}).`
        )
      }
    }
    if (problems.length > 0) {
      throw new CurriculumClassMoveException(problems, 'Cannot repair the placements')
    }

    for (const row of rows) {
      await trx
        .from('curriculum_stage_classes')
        .where('id', row.placementId)
        .update({ curriculum_id: row.toCurriculumId, updated_at: nowTimestamp() })
    }
    return rows
  }
}
