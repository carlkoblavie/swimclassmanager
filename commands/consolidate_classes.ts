import { BaseCommand, flags } from '@adonisjs/core/ace'

export default class ConsolidateClasses extends BaseCommand {
  static commandName = 'classes:consolidate'
  static description =
    'Fold the live classes that run the same curriculum class on the same Level stage (one per cycle) into one class, ' +
    'moving their lessons and placed children, and release every class from its cycle (lessons carry it). ' +
    'Refuses, changing nothing, when two such classes have a lesson on the same date.'
  static options = { startApp: true }

  @flags.number({ description: 'Limit to one school' })
  declare schoolId?: number

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    // Loaded here, not at the top: ace imports every command before the app boots, and a
    // top-level service import can break every ace command (see commands/rename_plans.ts).
    const { default: ClassConsolidationService } =
      await import('#services/class_consolidation_service')
    const { default: ClassAuthoringException } =
      await import('#exceptions/class_authoring_exception')

    let summary
    try {
      summary = await new ClassConsolidationService().consolidate({
        schoolId: this.schoolId,
        dryRun: this.dryRun,
      })
    } catch (error) {
      if (error instanceof ClassAuthoringException) {
        this.logger.error(error.message)
        this.exitCode = 1
        return
      }
      throw error
    }

    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }
    for (const group of summary.groups) {
      this.logger.info(
        `"${group.name}": kept class ${group.keptCode} (${group.keptClassId}), folded ${group.foldedClassIds.join(', ')}; ` +
          `${group.lessonsMoved} lesson(s) and ${group.enrolmentsMoved} placed child(ren) moved`
      )
    }
    this.logger.info(`${summary.releasedFromTerm} class(es) released from their cycle.`)
    this.logger.success(this.dryRun ? 'Consolidation dry run complete.' : 'Consolidated.')
  }
}
