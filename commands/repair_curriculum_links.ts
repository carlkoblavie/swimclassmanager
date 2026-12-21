import { BaseCommand, flags } from '@adonisjs/core/ace'
import CurriculumClassMoveService from '#services/curriculum_class_move_service'
import CurriculumClassMoveException from '#exceptions/curriculum_class_move_exception'

export default class RepairCurriculumLinks extends BaseCommand {
  static commandName = 'curriculum:repair-links'
  static description =
    "Fix class placements whose curriculum disagrees with their stage's curriculum (the stage wins). " +
    'Refuses, changing nothing, if a fix would place a class in one curriculum twice.'
  static options = { startApp: true }

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    const service = await this.app.container.make(CurriculumClassMoveService)
    let repaired
    try {
      repaired = await service.repairLinks({ dryRun: this.dryRun })
    } catch (error) {
      if (error instanceof CurriculumClassMoveException) {
        this.logger.error(error.message)
        this.exitCode = 1
        return
      }
      throw error
    }

    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }
    for (const row of repaired) {
      this.logger.info(
        `  placement ${row.placementId} "${row.className}" in stage "${row.stageName}" (${row.stageId}): ` +
          `curriculum ${row.fromCurriculumId} -> ${row.toCurriculumId}`
      )
    }
    this.logger.success(
      `${repaired.length} placement(s) ${this.dryRun ? 'would be repaired' : 'repaired'}.`
    )
  }
}
