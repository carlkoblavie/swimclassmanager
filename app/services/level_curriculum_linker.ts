import Curriculum from '#models/curriculum'
import Level from '#models/level'
import LevelCurriculumException from '#exceptions/level_curriculum_exception'
import LevelCurriculumService from '#services/level_curriculum_service'
import { curriculumNameFor } from '#services/curriculum_import_service'
import { byName } from '#services/natural_sort'

export type LinkReport = {
  linked: string[]
  alreadyLinked: string[]
  skipped: { level: string; reason: string }[]
}

/** Links existing Levels to their organisation's curricula by name. */
export default class LevelCurriculumLinker {
  constructor(protected levelCurricula = new LevelCurriculumService()) {}

  async run(organisationId: number, options: { dryRun: boolean }): Promise<LinkReport> {
    const report: LinkReport = { linked: [], alreadyLinked: [], skipped: [] }
    const curricula = await Curriculum.query().where('organisationId', organisationId)
    const levels = await Level.query()
      .withScopes((scopes) => scopes.forOrganisation(organisationId))
      .preload('stages')
    levels.sort((a, b) => byName(a.name, b.name))

    for (const level of levels) {
      const baseName = curriculumNameFor(level.name)
      const curriculum = curricula.find(
        (candidate) => candidate.name.trim().toLowerCase() === baseName.toLowerCase()
      )
      const skip = (reason: string) => report.skipped.push({ level: level.name, reason })

      if (!curriculum) {
        skip(`No curriculum named ${baseName}`)
        continue
      }
      if (curriculum.status !== 'published') {
        skip(`${curriculum.name} is not published`)
        continue
      }
      const stageCount = level.stages.length
      if (stageCount === 0) {
        skip('No Level stages to size it from')
        continue
      }

      const entry = `${level.name} → ${curriculum.name}, ${stageCount === 1 ? 'stage 1' : `stages 1–${stageCount}`}`
      if (level.curriculumId === curriculum.id && level.stageCount === stageCount) {
        report.alreadyLinked.push(entry)
        continue
      }

      const before = { curriculumId: level.curriculumId, stageCount: level.stageCount }
      try {
        await this.levelCurricula.link(level, curriculum.id, stageCount)
      } catch (error) {
        if (error instanceof LevelCurriculumException) {
          skip(error.message)
          continue
        }
        throw error
      }
      report.linked.push(entry)

      if (options.dryRun) {
        // The service validates by saving; put the Level back as it was.
        level.curriculumId = before.curriculumId
        level.stageCount = before.stageCount
        await level.save()
      }
    }
    return report
  }
}
