import Curriculum from '#models/curriculum'
import Level from '#models/level'
import LevelCurriculumException from '#exceptions/level_curriculum_exception'

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export default class LevelCurriculumService {
  /** Link a Level to the first `stageCount` stages of a curriculum; `null` unlinks. */
  async link(level: Level, curriculumId: number | null, stageCount: number | null) {
    if (curriculumId === null) {
      level.curriculumId = null
      level.stageCount = null
      await level.save()
      return
    }

    await level.load('program')
    await level.load('stages', (query) => query.orderBy('position'))

    const curriculum = await Curriculum.query()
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
}
