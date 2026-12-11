import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Curriculum from '#models/curriculum'
import Level from '#models/level'
import LevelCurriculumException from '#exceptions/level_curriculum_exception'
import { byName } from '#services/natural_sort'

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export default class LevelCurriculumService {
  /** Link a Level to the first `stageCount` stages of a curriculum; `null` unlinks. */
  async link(
    level: Level,
    curriculumId: number | null,
    stageCount: number | null,
    trx?: TransactionClientContract
  ) {
    if (trx) {
      level.useTransaction(trx)
    }
    if (curriculumId === null) {
      level.curriculumId = null
      level.stageCount = null
      await level.save()
      return
    }

    await level.load('program')
    await level.load('stages', (query) => query.orderBy('position'))

    const curriculum = await Curriculum.query(trx ? { client: trx } : undefined)
      .where('id', curriculumId)
      .where('organisationId', level.program.organisationId)
      .preload('stages')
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

    const covered = curriculum.stages.slice(0, count)
    const own = level.stages
    const matches =
      own.length === 0 ||
      (own.length === count &&
        own.every((stage, index) => sameName(stage.name, covered[index].name)))
    if (!matches) {
      throw new LevelCurriculumException(
        `This Level's stages (${own.map((s) => s.name).join(', ')}) don't match ${curriculum.name} stages 1–${count} (${covered.map((s) => s.name).join(', ')}).`
      )
    }

    level.curriculumId = curriculum.id
    level.stageCount = count
    await level.save()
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
