import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import db from '@adonisjs/lucid/services/db'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import LevelStage from '#models/level_stage'
import LevelStageSkill from '#models/level_stage_skill'
import SwimmingClass from '#models/swimming_class'
import {
  assertSkillsUnused,
  deleteSkills,
  loadCodeState,
  reserveStageCode,
} from '#services/program_authoring_service'
import type { CodeState } from '#services/program_authoring_service'
import Level from '#models/level'
import LevelCurriculumException from '#exceptions/level_curriculum_exception'
import ProgramAuthoringException from '#exceptions/program_authoring_exception'
import { byName } from '#services/natural_sort'
import StageInstructorService from '#services/stage_instructor_service'

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The distinct terms the classes run in, e.g. "Term 1 2026 and Term 2 2026". */
function describeTerms(classes: SwimmingClass[]): string {
  const labels = new Map<string, number>()
  for (const swimmingClass of classes) {
    const term = swimmingClass.term
    if (term) {
      labels.set(`${term.name} ${term.swimYear.name}`, term.startsOn.toMillis())
    } else {
      labels.set('no term', Number.POSITIVE_INFINITY)
    }
  }
  const sorted = [...labels].sort((a, b) => a[1] - b[1]).map(([label]) => label)
  return sorted.length <= 1
    ? (sorted[0] ?? '')
    : `${sorted.slice(0, -1).join(', ')} and ${sorted[sorted.length - 1]}`
}

export default class LevelCurriculumService {
  /**
   * Link a Level to the first `stageCount` stages of a curriculum and make the
   * Level's own stages mirror them; `null` unlinks and keeps the stages. Runs
   * on the caller's transaction when given, else in its own.
   */
  async link(
    level: Level,
    curriculumId: number | null,
    stageCount: number | null,
    trx?: TransactionClientContract
  ) {
    if (trx) {
      level.useTransaction(trx)
      return this.write(level, curriculumId, stageCount, trx)
    }
    // Work on a fresh copy so the caller's Level is not left bound to a finished transaction.
    const done = await db.transaction(async (own) => {
      const target = await Level.query({ client: own }).where('id', level.id).firstOrFail()
      await this.write(target, curriculumId, stageCount, own)
      return { curriculumId: target.curriculumId, stageCount: target.stageCount }
    })
    level.merge(done)
    level.$hydrateOriginals()
  }

  private async write(
    level: Level,
    curriculumId: number | null,
    stageCount: number | null,
    trx: TransactionClientContract
  ) {
    await this.assertCurriculumChangeable(level, curriculumId, trx)

    if (curriculumId === null) {
      level.curriculumId = null
      level.stageCount = null
      await level.save()
      return
    }

    await level.load('program')

    const curriculum = await Curriculum.query({ client: trx })
      .where('id', curriculumId)
      .where('organisationId', level.program.organisationId)
      .preload('stages', (query) => query.orderBy('position'))
      .first()
    if (!curriculum) {
      throw new LevelCurriculumException('Choose a curriculum from this organisation.')
    }
    if (curriculum.status !== 'published') {
      throw new LevelCurriculumException('Publish this curriculum before a Level can use it.')
    }

    const available = curriculum.stages.length
    if (!Number.isInteger(stageCount) || stageCount! < 1 || stageCount! > available) {
      throw new LevelCurriculumException(`Choose between 1 and ${available} stages.`)
    }
    const count = stageCount as number

    await this.syncStages(level, curriculum.stages.slice(0, count), trx)

    level.curriculumId = curriculum.id
    level.stageCount = count
    await level.save()
  }

  /**
   * A linked Level's classes run its curriculum's classes: refuse moving it to
   * another curriculum (or none) while it has any class, cancelled included.
   * Linking a Level that has no curriculum yet, or changing only the stage
   * count, is not a change of curriculum.
   */
  private async assertCurriculumChangeable(
    level: Level,
    curriculumId: number | null,
    trx: TransactionClientContract
  ) {
    const current = await Level.query({ client: trx })
      .where('id', level.id)
      .select('curriculumId')
      .firstOrFail()
    if (current.curriculumId === null || current.curriculumId === curriculumId) {
      return
    }
    const classes = await SwimmingClass.query({ client: trx })
      .where('levelId', level.id)
      .preload('term', (termQuery) => termQuery.preload('swimYear'))
    if (classes.length === 0) {
      return
    }
    const terms = describeTerms(classes)
    const where = terms === 'no term' ? '' : ` in ${terms}`
    throw new LevelCurriculumException(
      `This level has scheduled classes${where} — its curriculum can't be changed.`
    )
  }

  /** Make the Level's stages the covered curriculum stages, by position. */
  private async syncStages(
    level: Level,
    covered: CurriculumStage[],
    trx: TransactionClientContract
  ) {
    const own = await LevelStage.query({ client: trx })
      .where('levelId', level.id)
      .orderBy('position')
    const extra = own.slice(covered.length)

    // Refuse before touching anything when a stage to remove is still in use.
    for (const [offset, stage] of extra.entries()) {
      const classes = await SwimmingClass.query({ client: trx })
        .where('levelStageId', stage.id)
        .orWhere('prerequisiteStageId', stage.id)
        .preload('level')
        .preload('term', (termQuery) => termQuery.preload('swimYear'))
      if (classes.length > 0) {
        const byLevel = new Map<string, SwimmingClass[]>()
        for (const swimmingClass of classes) {
          const name = swimmingClass.level.name
          byLevel.set(name, [...(byLevel.get(name) ?? []), swimmingClass])
        }
        const where = [...byLevel.keys()]
          .sort(byName)
          .map((name) => `${name} (${describeTerms(byLevel.get(name)!)})`)
          .join(', ')
        throw new LevelCurriculumException(
          `Stage ${covered.length + offset + 1} (${stage.name}) has scheduled classes in ${where}, so it can't be removed.`
        )
      }
    }
    for (const [offset, stage] of extra.entries()) {
      const assigned = await db
        .from('enrollment_stages')
        .useTransaction(trx)
        .where('level_stage_id', stage.id)
        .first()
      if (assigned) {
        throw new LevelCurriculumException(
          `Stage ${covered.length + offset + 1} (${stage.name}) has learners assigned. Move them to another stage first.`
        )
      }
    }

    // Positions are unique per level: park the kept stages on negative slots first.
    for (const [index, stage] of own.entries()) {
      stage.useTransaction(trx)
      stage.position = -(index + 1)
      await stage.save()
    }

    if (extra.length > 0) {
      const extraIds = extra.map((stage) => stage.id)
      const skills = await LevelStageSkill.query({ client: trx }).whereIn('levelStageId', extraIds)
      const skillIds = skills.map((skill) => skill.id)
      try {
        await assertSkillsUnused(skillIds, trx)
      } catch (error) {
        if (error instanceof ProgramAuthoringException) {
          throw new LevelCurriculumException(error.message)
        }
        throw error
      }
      await deleteSkills(skillIds, trx, level.program.organisationId)
      await LevelStage.query({ client: trx }).whereIn('id', extraIds).delete()
    }

    let codes: CodeState | null = null
    for (const [index, wanted] of covered.entries()) {
      const existing = own[index]
      if (existing) {
        existing.useTransaction(trx)
        existing.merge({ name: wanted.name, position: index + 1 })
        await existing.save()
        continue
      }
      codes ??= await loadCodeState(trx)
      const created = await LevelStage.create(
        {
          levelId: level.id,
          name: wanted.name,
          position: index + 1,
          code: reserveStageCode(level.code, codes),
          classesCount: 1,
          description: null,
        },
        { client: trx }
      )
      // Instructors are set on the Level: a stage added to it takes the Level's staffing.
      await new StageInstructorService().inheritStaffing(created, trx)
    }
  }

  /**
   * Why the Level's stages cannot take the curriculum's first `count` stages
   * by name, or null when it has no stages or they already match.
   */
  stagesMismatch(level: Level, curriculum: Curriculum, count: number): string | null {
    const own = [...level.stages].sort((a, b) => a.position - b.position)
    const stages = [...curriculum.stages].sort((a, b) => a.position - b.position)
    if (own.length === 0 || count > stages.length) {
      return null
    }
    const covered = stages.slice(0, count)
    const matches =
      own.length === count && own.every((stage, index) => sameName(stage.name, covered[index].name))
    if (matches) {
      return null
    }
    return `This Level's stages (${own.map((s) => s.name).join(', ')}) don't match ${curriculum.name} stages 1–${count} (${covered.map((s) => s.name).join(', ')}).`
  }

  /** Rename the Level stage at a curriculum stage's position, for every Level covering it. */
  async syncStageName(curriculumStageId: number, trx?: TransactionClientContract): Promise<void> {
    const options = trx ? { client: trx } : undefined
    const stage = await CurriculumStage.query(options).where('id', curriculumStageId).firstOrFail()
    const levels = await Level.query(options)
      .where('curriculumId', stage.curriculumId)
      .where('stageCount', '>=', stage.position)
    for (const level of levels) {
      const own = await LevelStage.query(options).where('levelId', level.id).orderBy('position')
      const target = own[stage.position - 1]
      if (target && target.name !== stage.name) {
        if (trx) target.useTransaction(trx)
        target.name = stage.name
        await target.save()
      }
    }
  }

  /** Levels linked to the curriculum, with their program. */
  async levelsUsing(curriculumId: number): Promise<Level[]> {
    return Level.query().where('curriculumId', curriculumId).preload('program').orderBy('id')
  }

  /** The largest number of stages any Level using the curriculum covers; 0 if none. */
  async coveredStageCount(curriculumId: number): Promise<number> {
    const row = await Level.query()
      .where('curriculumId', curriculumId)
      .max('stage_count as top')
      .first()
    return Number(row?.$extras.top ?? 0)
  }

  /** Level names in natural order, joined for a message. */
  describe(levels: Level[]): string {
    return levels
      .map((level) => level.name)
      .sort(byName)
      .join(', ')
  }

  /** Why the curriculum cannot be unpublished or deleted, or null when no Level uses it. */
  async refusalForUsed(curriculum: Curriculum): Promise<string | null> {
    const levels = await this.levelsUsing(curriculum.id)
    if (levels.length === 0) {
      return null
    }
    return `${curriculum.name} is used by ${this.describe(levels)}. Unlink those Levels first.`
  }

  /** Why the stage at `position` cannot be deleted, or null when no Level covers it. */
  async refusalForDelete(curriculumId: number, position: number): Promise<string | null> {
    const levels = await Level.query()
      .where('curriculumId', curriculumId)
      .where('stageCount', '>=', position)
    if (levels.length === 0) {
      return null
    }
    return `Stage ${position} is used by ${this.describe(levels)}.`
  }

  /**
   * Why swapping stage positions `from` and `to` is refused, or null. A Level
   * is crossed when exactly one of the two positions lies within its range.
   */
  async refusalForMove(curriculumId: number, from: number, to: number): Promise<string | null> {
    const levels = await Level.query().where('curriculumId', curriculumId)
    const crossed = levels.filter((level) => from <= level.stageCount! !== to <= level.stageCount!)
    if (crossed.length === 0) {
      return null
    }
    return `Moving this stage would change the stages ${this.describe(crossed)} uses.`
  }
}
