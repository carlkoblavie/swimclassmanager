import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import LevelMergeService from '#services/level_merge_service'
import LevelMergeException from '#exceptions/level_merge_exception'

export default class MergeLevels extends BaseCommand {
  static commandName = 'levels:merge'
  static description =
    'Merge levels into one: moves plans, enrolments, classes, purchase items, settings and stage content onto the first level ' +
    '(stages matched by name), then deletes the merged-away levels. Refuses, changing nothing, if anything cannot move.'
  static options = { startApp: true }

  @args.string({ description: 'Id of the level to merge into' })
  declare into: string

  @args.spread({ description: 'Ids of the levels to merge into it' })
  declare from: string[]

  @flags.string({ description: 'New name for the merged level' })
  declare rename?: string

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    const intoId = Number(this.into)
    const fromIds = this.from.map(Number)
    if (!Number.isInteger(intoId) || fromIds.some((id) => !Number.isInteger(id))) {
      this.logger.error('Level ids must be whole numbers.')
      this.exitCode = 1
      return
    }

    const service = await this.app.container.make(LevelMergeService)
    let summary
    try {
      summary = await service.merge(intoId, fromIds, { rename: this.rename, dryRun: this.dryRun })
    } catch (error) {
      if (error instanceof LevelMergeException) {
        this.logger.error(error.message)
        this.exitCode = 1
        return
      }
      throw error
    }

    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }
    this.logger.info(
      `Level ${summary.intoLevelId} "${summary.levelName}", capacity ${summary.capacity ?? 'none'}; ` +
        `deleted: ${summary.deletedLevelIds.join(', ')}`
    )
    for (const [key, total] of Object.entries(summary.moved)) {
      this.logger.info(`  moved ${key}: ${total}`)
    }
    for (const [key, total] of Object.entries(summary.deduplicated)) {
      this.logger.info(`  deduplicated ${key}: ${total}`)
    }
    this.logger.success(this.dryRun ? 'Level merge dry run complete.' : 'Merged.')
  }
}
