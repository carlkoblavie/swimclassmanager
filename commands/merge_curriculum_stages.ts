import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import CurriculumStageMergeService from '#services/curriculum_stage_merge_service'
import CurriculumStageMergeException from '#exceptions/curriculum_stage_merge_exception'

export default class MergeCurriculumStages extends BaseCommand {
  static commandName = 'curriculum:merge-stages'
  static description =
    "Merge stage B of a curriculum into stage A (B's classes after A's, skills deduped), and the same-named stages of every " +
    'level that follows it (classes, progress, instructors, stage skills and drills moved). Refuses, changing nothing, if anything cannot move.'
  static options = { startApp: true }

  @args.string({ description: 'The curriculum: id or exact name' })
  declare curriculum: string

  @args.string({ description: 'Name of the stage to keep (A)' })
  declare stageA: string

  @args.string({ description: 'Name of the stage merged into it and deleted (B)' })
  declare stageB: string

  @flags.string({ description: 'New name for the merged stage' })
  declare rename?: string

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    const service = await this.app.container.make(CurriculumStageMergeService)
    let summary
    try {
      summary = await service.merge(this.curriculum, this.stageA, this.stageB, {
        rename: this.rename,
        dryRun: this.dryRun,
      })
    } catch (error) {
      if (error instanceof CurriculumStageMergeException) {
        this.logger.error(error.message)
        this.exitCode = 1
        return
      }
      throw error
    }

    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }
    const list = (stages: { id: number; name: string; position: number }[]) =>
      stages.map((stage) => `${stage.position}. ${stage.name} (${stage.id})`).join(', ')
    this.logger.info(
      `Curriculum "${summary.curriculum.name}" (${summary.curriculum.id}): stage ${summary.deletedStageId} merged into ` +
        `${summary.keptStageId} "${summary.stageName}"; ${summary.placementsMoved} class placement(s) moved, ` +
        `skills ${summary.skillsMoved} moved, ${summary.skillsDeduplicated} deduplicated`
    )
    this.logger.info(`  stages: ${list(summary.stages)}`)
    for (const level of summary.levels) {
      this.logger.info(
        `Level "${level.levelName}" (${level.levelId}): stage ${level.deletedStageId} merged into ${level.keptStageId}, ` +
          `classes count ${level.classesCount ?? 'none'}`
      )
      for (const [key, total] of Object.entries(level.moved)) {
        this.logger.info(`  moved ${key}: ${total}`)
      }
      for (const [key, total] of Object.entries(level.deduplicated)) {
        this.logger.info(`  deduplicated ${key}: ${total}`)
      }
      if (level.clearedSelfPrerequisites > 0) {
        this.logger.info(`  cleared own-stage prerequisites: ${level.clearedSelfPrerequisites}`)
      }
      this.logger.info(`  stages: ${list(level.stages)}`)
    }
    if (summary.levels.length === 0) {
      this.logger.info('No level follows this curriculum.')
    }
    this.logger.success(this.dryRun ? 'Stage merge dry run complete.' : 'Merged.')
  }
}
