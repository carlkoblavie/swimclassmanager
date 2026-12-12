import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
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

function stagesWording(count: number) {
  return count === 1 ? 'stage 1' : `stages 1–${count}`
}

/** Links existing Levels to their organisation's curricula by name. */
export default class LevelCurriculumLinker {
  constructor(protected levelCurricula = new LevelCurriculumService()) {}

  /** One transaction for the whole pass: a dry run rolls it back, a real run commits it. */
  async run(organisationId: number, options: { dryRun: boolean }): Promise<LinkReport> {
    const report: LinkReport = { linked: [], alreadyLinked: [], skipped: [] }
    const trx = await db.transaction()
    try {
      await this.pass(organisationId, trx, report)
      if (options.dryRun) {
        await trx.rollback()
      } else {
        await trx.commit()
      }
    } catch (error) {
      await trx.rollback()
      throw error
    }
    return report
  }

  /** The Level's current link as "Name, stages 1–N", or null when it has none. */
  private async describePrevious(
    level: Level,
    curricula: Curriculum[],
    trx: TransactionClientContract
  ): Promise<string | null> {
    if (!level.curriculumId) return null
    const old =
      curricula.find((candidate) => candidate.id === level.curriculumId) ??
      (await Curriculum.query({ client: trx }).where('id', level.curriculumId).first())
    if (!old) return null
    return level.stageCount ? `${old.name}, ${stagesWording(level.stageCount)}` : old.name
  }

  private async pass(organisationId: number, trx: TransactionClientContract, report: LinkReport) {
    const curricula = await Curriculum.query({ client: trx })
      .where('organisationId', organisationId)
      .preload('stages', (query) => query.orderBy('position'))
    const levels = await Level.query({ client: trx })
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

      const entry = `${level.name} → ${curriculum.name}, ${stagesWording(stageCount)}`
      if (level.curriculumId === curriculum.id && level.stageCount === stageCount) {
        report.alreadyLinked.push(entry)
        continue
      }

      const mismatch = this.levelCurricula.stagesMismatch(level, curriculum, stageCount)
      if (mismatch) {
        skip(mismatch)
        continue
      }

      const previous = await this.describePrevious(level, curricula, trx)
      try {
        await this.levelCurricula.link(level, curriculum.id, stageCount, trx)
      } catch (error) {
        if (error instanceof LevelCurriculumException) {
          skip(error.message)
          continue
        }
        throw error
      }
      report.linked.push(previous ? `${entry} (was ${previous})` : entry)
    }
  }
}
