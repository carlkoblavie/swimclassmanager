import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import LevelStage from '#models/level_stage'
import PositionService from '#services/position_service'
import LevelStageFoldService, { type FoldTally } from '#services/level_stage_fold_service'
import CurriculumStageMergeException from '#exceptions/curriculum_stage_merge_exception'

export type StageMergeOptions = {
  /** New name for the merged stage (curriculum and levels). Stage A's name when omitted. */
  rename?: string
  /** Do the whole merge, report it, then roll everything back. */
  dryRun?: boolean
}

export type MergedLevelStage = {
  levelId: number
  levelName: string
  keptStageId: number
  deletedStageId: number
  classesCount: number | null
  /** Rows re-pointed, keyed by table or `table.column` (see `FoldTally`). */
  moved: Record<string, number>
  deduplicated: Record<string, number>
  /** Classes on the merged stage whose prerequisite became their own stage; cleared. */
  clearedSelfPrerequisites: number
  /** The level's stages after the merge, in order. */
  stages: { id: number; name: string; position: number }[]
}

export type StageMergeSummary = {
  curriculum: { id: number; name: string }
  keptStageId: number
  deletedStageId: number
  stageName: string
  /** Stage B's class placements appended after stage A's. */
  placementsMoved: number
  /** Stage B's skills moved onto A, and those A already had (dropped). */
  skillsMoved: number
  skillsDeduplicated: number
  /** The curriculum's stages after the merge, in order. */
  stages: { id: number; name: string; position: number }[]
  levels: MergedLevelStage[]
}

type CurriculumRow = { id: number; name: string }
type StageRow = { id: number; name: string; position: number }
type LevelRow = { id: number; name: string }
type LevelStageRow = StageRow & { classes_count: number | null }
type LevelPair = { level: LevelRow; a: LevelStageRow; b: LevelStageRow }

function nowTimestamp() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function normalise(name: string) {
  return name.trim().toLowerCase()
}

/** A whole number given as a number or a string of digits, else null. */
function asId(ref: number | string): number | null {
  if (typeof ref === 'number') return Number.isInteger(ref) ? ref : null
  return /^\d+$/.test(ref.trim()) ? Number(ref.trim()) : null
}

/**
 * Pick stages A and B out of a stage list by name. Pushes a problem for a
 * missing or doubled name, or a new name another stage already has.
 */
function pickPair<T extends StageRow>(
  owner: string,
  stages: T[],
  nameA: string,
  nameB: string,
  newName: string,
  problems: string[]
): { a: T; b: T } | null {
  const pick = (name: string) => {
    const matches = stages.filter((stage) => normalise(stage.name) === normalise(name))
    if (matches.length === 0) {
      problems.push(
        `${owner} has no stage called "${name}" (it has: ${
          stages.map((stage) => stage.name).join(', ') || 'none'
        }).`
      )
      return null
    }
    if (matches.length > 1) {
      problems.push(`${owner} has ${matches.length} stages called "${name}".`)
      return null
    }
    return matches[0]
  }
  const a = pick(nameA)
  const b = pick(nameB)
  if (!a || !b) return null

  const clash = stages.find(
    (stage) =>
      stage.id !== a.id && stage.id !== b.id && normalise(stage.name) === normalise(newName)
  )
  if (clash) {
    problems.push(`${owner} already has another stage called "${clash.name}".`)
  }
  return { a, b }
}

/**
 * Merges two stages of a curriculum into one, and the same two stages of
 * every level that follows that curriculum.
 *
 * In one transaction:
 * - Curriculum: stage A is kept (renamed); stage B's class placements are
 *   appended after A's, same relative order; B's skills move onto A unless
 *   A already covers that bank skill; B is deleted and the stages renumbered.
 * - Each level following the curriculum: its stage named like A is kept
 *   (renamed) and everything on its stage named like B is folded onto it by
 *   `LevelStageFoldService` (scheduled classes, prerequisites, learner
 *   progress — combined per enrolment, instructors, stage skills and drills
 *   with their class/lesson uses, activities). `classes_count` becomes A + B
 *   (null when either was null). B is deleted and the stages renumbered;
 *   learners' stage progress is renumbered to match.
 *
 * Refuses, changing nothing, when a stage name is missing or doubled, A and
 * B are the same stage, the new name is taken, or anything would be left
 * pointing at a deleted stage.
 */
export default class CurriculumStageMergeService {
  constructor(private stages: LevelStageFoldService = new LevelStageFoldService()) {}

  async merge(
    curriculumRef: number | string,
    stageA: string,
    stageB: string,
    opts: StageMergeOptions = {}
  ): Promise<StageMergeSummary> {
    const trx = await db.transaction()
    try {
      const summary = await this.run(trx, curriculumRef, stageA, stageB, opts)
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
    trx: TransactionClientContract,
    curriculumRef: number | string,
    nameA: string,
    nameB: string,
    opts: StageMergeOptions
  ): Promise<StageMergeSummary> {
    const curriculum = await this.findCurriculum(trx, curriculumRef)
    const problems: string[] = []
    if (normalise(nameA) === normalise(nameB)) {
      throw new CurriculumStageMergeException([
        `"${nameA}" and "${nameB}" are the same stage; name two different stages.`,
      ])
    }

    const curriculumStages = (await trx
      .from('curriculum_stages')
      .select('id', 'name', 'position')
      .where('curriculum_id', curriculum.id)
      .orderBy('position')) as StageRow[]
    const owner = `Curriculum "${curriculum.name}" (${curriculum.id})`
    const pair = pickPair(
      owner,
      curriculumStages,
      nameA,
      nameB,
      opts.rename?.trim() || nameA,
      problems
    )
    const stageName = opts.rename?.trim() || pair?.a.name || nameA.trim()

    const levels = (await trx
      .from('levels')
      .select('id', 'name')
      .where('curriculum_id', curriculum.id)
      .orderBy('id')) as LevelRow[]
    const levelPairs: LevelPair[] = []
    for (const level of levels) {
      const stages = (await trx
        .from('level_stages')
        .select('id', 'name', 'position', 'classes_count')
        .where('level_id', level.id)
        .orderBy('position')) as LevelStageRow[]
      const found = pickPair(
        `Level "${level.name}" (${level.id})`,
        stages,
        nameA,
        nameB,
        stageName,
        problems
      )
      if (found) levelPairs.push({ level, ...found })
    }

    if (problems.length > 0 || !pair) {
      throw new CurriculumStageMergeException(problems)
    }

    const positions = new PositionService()
    const { placementsMoved, skillsMoved, skillsDeduplicated } = await this.mergeCurriculumStage(
      trx,
      positions,
      pair.a,
      pair.b,
      stageName
    )

    const mergedLevels: MergedLevelStage[] = []
    for (const levelPair of levelPairs) {
      mergedLevels.push(await this.mergeLevelStage(trx, levelPair, stageName, problems))
    }

    if (problems.length === 0) {
      problems.push(
        ...(await this.stages.leftoverReferences(trx, [
          { table: 'curriculum_stages', ids: [pair.b.id], noun: 'curriculum stage' },
          {
            table: 'level_stages',
            ids: levelPairs.map((levelPair) => levelPair.b.id),
            noun: 'level stage',
          },
        ]))
      )
    }
    if (problems.length > 0) {
      throw new CurriculumStageMergeException(problems)
    }

    await trx.from('curriculum_stages').where('id', pair.b.id).delete()
    await positions.compact(CurriculumStage.query().where('curriculumId', curriculum.id), trx)

    for (const [index, levelPair] of levelPairs.entries()) {
      await trx.from('level_stages').where('id', levelPair.b.id).delete()
      await positions.compact(LevelStage.query().where('levelId', levelPair.level.id), trx)
      await this.renumberProgress(trx, levelPair.a.id)
      mergedLevels[index].stages = await this.stageList(
        trx,
        'level_stages',
        'level_id',
        levelPair.level.id
      )
    }

    return {
      curriculum: { id: curriculum.id, name: curriculum.name },
      keptStageId: pair.a.id,
      deletedStageId: pair.b.id,
      stageName,
      placementsMoved,
      skillsMoved,
      skillsDeduplicated,
      stages: await this.stageList(trx, 'curriculum_stages', 'curriculum_id', curriculum.id),
      levels: mergedLevels,
    }
  }

  private async findCurriculum(
    trx: TransactionClientContract,
    ref: number | string
  ): Promise<CurriculumRow> {
    const id = asId(ref)
    const rows = (await (id !== null
      ? trx.from('curricula').select('id', 'name').where('id', id)
      : trx
          .from('curricula')
          .select('id', 'name')
          .where('name', String(ref).trim()))) as CurriculumRow[]
    if (rows.length === 0) {
      throw new CurriculumStageMergeException([`No curriculum "${ref}".`])
    }
    if (rows.length > 1) {
      throw new CurriculumStageMergeException([
        `More than one curriculum is called "${ref}" (ids ${rows.map((row) => row.id).join(', ')}); use the id.`,
      ])
    }
    return rows[0]
  }

  /** B's placements after A's, B's skills onto A (deduped by bank skill), A renamed. */
  private async mergeCurriculumStage(
    trx: TransactionClientContract,
    positions: PositionService,
    a: StageRow,
    b: StageRow,
    stageName: string
  ) {
    const now = nowTimestamp()
    await positions.compact(CurriculumStageClass.query().where('curriculumStageId', a.id), trx)
    const [{ total: placedOnA }] = await trx
      .from('curriculum_stage_classes')
      .where('curriculum_stage_id', a.id)
      .count('* as total')
    const placements = await trx
      .from('curriculum_stage_classes')
      .where('curriculum_stage_id', b.id)
      .orderBy('position')
      .orderBy('id')
    for (const [index, placement] of placements.entries()) {
      await trx
        .from('curriculum_stage_classes')
        .where('id', placement.id)
        .update({
          curriculum_stage_id: a.id,
          position: Number(placedOnA) + index + 1,
          updated_at: now,
        })
    }

    const skillsOnA = await trx
      .from('curriculum_stage_skills')
      .where('curriculum_stage_id', a.id)
      .orderBy('position')
      .orderBy('id')
    for (const [index, skill] of skillsOnA.entries()) {
      if (skill.position !== index + 1) {
        await trx
          .from('curriculum_stage_skills')
          .where('id', skill.id)
          .update({ position: index + 1 })
      }
    }
    const covered = new Set(skillsOnA.map((skill) => skill.skill_bank_skill_id))
    const skillsOnB = await trx
      .from('curriculum_stage_skills')
      .where('curriculum_stage_id', b.id)
      .orderBy('position')
      .orderBy('id')
    let skillsMoved = 0
    let skillsDeduplicated = 0
    for (const skill of skillsOnB) {
      if (covered.has(skill.skill_bank_skill_id)) {
        await trx.from('curriculum_stage_skills').where('id', skill.id).delete()
        skillsDeduplicated++
        continue
      }
      skillsMoved++
      covered.add(skill.skill_bank_skill_id)
      await trx
        .from('curriculum_stage_skills')
        .where('id', skill.id)
        .update({
          curriculum_stage_id: a.id,
          position: skillsOnA.length + skillsMoved,
          updated_at: now,
        })
    }

    await trx
      .from('curriculum_stages')
      .where('id', a.id)
      .update({ name: stageName, updated_at: now })

    return { placementsMoved: placements.length, skillsMoved, skillsDeduplicated }
  }

  private async mergeLevelStage(
    trx: TransactionClientContract,
    { level, a, b }: LevelPair,
    stageName: string,
    problems: string[]
  ): Promise<MergedLevelStage> {
    const tally: FoldTally = { moved: {}, deduplicated: {}, problems }
    await this.stages.fold(trx, b.id, a.id, tally, { progressClash: 'combine' })

    // A class on B that required A (or the reverse) now requires its own stage.
    const cleared = await trx
      .from('swimming_classes')
      .where('level_stage_id', a.id)
      .where('prerequisite_stage_id', a.id)
      .update({ prerequisite_stage_id: null })
    const clearedSelfPrerequisites = Number(Array.isArray(cleared) ? cleared[0] : cleared) || 0

    const classesCount =
      a.classes_count === null || b.classes_count === null
        ? null
        : Number(a.classes_count) + Number(b.classes_count)
    await trx
      .from('level_stages')
      .where('id', a.id)
      .update({ name: stageName, classes_count: classesCount, updated_at: nowTimestamp() })

    return {
      levelId: level.id,
      levelName: level.name,
      keptStageId: a.id,
      deletedStageId: b.id,
      classesCount,
      moved: tally.moved,
      deduplicated: tally.deduplicated,
      clearedSelfPrerequisites,
      stages: [],
    }
  }

  /** Learners with progress on the merged stage: positions 0..n-1 in stage order again. */
  private async renumberProgress(trx: TransactionClientContract, stageId: number) {
    const progressRows = await trx
      .from('enrollment_stages')
      .where('level_stage_id', stageId)
      .select('enrollment_id')
    for (const { enrollment_id: enrollmentId } of progressRows) {
      const rows = await trx
        .from('enrollment_stages')
        .join('level_stages', 'level_stages.id', 'enrollment_stages.level_stage_id')
        .where('enrollment_stages.enrollment_id', enrollmentId)
        .orderBy('level_stages.position')
        .select('enrollment_stages.id as id', 'enrollment_stages.position as position')
      for (const [index, row] of rows.entries()) {
        if (Number(row.position) !== index) {
          await trx.from('enrollment_stages').where('id', row.id).update({ position: index })
        }
      }
    }
  }

  private async stageList(
    trx: TransactionClientContract,
    table: 'curriculum_stages' | 'level_stages',
    parentColumn: string,
    parentId: number
  ) {
    return (await trx
      .from(table)
      .select('id', 'name', 'position')
      .where(parentColumn, parentId)
      .orderBy('position')) as { id: number; name: string; position: number }[]
  }
}
