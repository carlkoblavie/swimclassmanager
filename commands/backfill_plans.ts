import { BaseCommand, flags } from '@adonisjs/core/ace'
import PlanBackfillService from '#services/plan_backfill_service'

export default class BackfillPlans extends BaseCommand {
  static commandName = 'plans:backfill'
  static description =
    'Mirror school_level_settings onto school_plan_settings and give every enrolment on a level with a plan an enrollment_plans row. ' +
    'Creates no plans unless --create-plans is passed; then fee-0 levels are skipped and new plans are inactive unless --activate is also passed.'
  static options = { startApp: true }

  @flags.number({ description: 'Limit the backfill to one organisation' })
  declare organisationId?: number

  @flags.boolean({
    description: 'Create a plan for each plan-less level with a non-zero default fee (inactive)',
  })
  declare createPlans: boolean

  @flags.boolean({ description: 'With --create-plans: create the new plans active (on sale)' })
  declare activate: boolean

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    if (this.activate && !this.createPlans) {
      this.logger.error('--activate only applies with --create-plans.')
      this.exitCode = 1
      return
    }

    const service = await this.app.container.make(PlanBackfillService)
    const summary = await service.backfill({
      organisationId: this.organisationId,
      createPlans: this.createPlans,
      activate: this.activate,
      dryRun: this.dryRun,
    })

    const would = this.dryRun ? 'would be ' : ''
    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }

    if (this.createPlans) {
      const state = this.activate ? 'active' : 'inactive'
      this.logger.info(
        `Plans: ${summary.created} ${would}created (${state}), ${summary.plansSkipped} level(s) already had one.`
      )
      for (const name of summary.createdForLevels) {
        this.logger.info(`  ${name}`)
      }
      if (summary.freeLevelsSkipped.length > 0) {
        this.logger.warning(
          `${summary.freeLevelsSkipped.length} level(s) with a default fee of 0 were skipped: ` +
            summary.freeLevelsSkipped.join(', ')
        )
      }
    } else {
      this.logger.info(
        `Plans: none created. ${summary.plansSkipped} level(s) have one, ` +
          `${summary.levelsWithoutPlan} have none and were left off sale (use --create-plans to create them).`
      )
    }
    this.logger.info(
      `School plan settings: ${summary.schoolPlanSettingsCreated} ${would}created, ` +
        `${summary.schoolPlanSettingsSkipped} already had one.`
    )
    this.logger.info(
      `Enrollment plans: ${summary.enrollmentPlansCreated} ${would}created, ` +
        `${summary.enrollmentPlansSkipped} already had one.`
    )
    if (summary.enrollmentsSkippedNoTerm > 0) {
      this.logger.warning(
        `${summary.enrollmentsSkippedNoTerm} enrolment(s) have no term and were skipped.`
      )
    }
    if (summary.enrollmentsSkippedNoPlan > 0) {
      this.logger.warning(
        `${summary.enrollmentsSkippedNoPlan} enrolment(s) are on a level with no plan and were skipped.`
      )
    }

    this.logger.success(this.dryRun ? 'Plan backfill dry run complete.' : 'Plan backfill complete.')
  }
}
