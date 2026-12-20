import { BaseCommand, flags } from '@adonisjs/core/ace'
import PlanBackfillService from '#services/plan_backfill_service'

export default class BackfillPlans extends BaseCommand {
  static commandName = 'plans:backfill'
  static description =
    'Seed one plan per existing level, mirror school_level_settings onto school_plan_settings, and give every enrolment an enrollment_plans row'
  static options = { startApp: true }

  @flags.number({ description: 'Limit the backfill to one organisation' })
  declare organisationId?: number

  async run() {
    const service = await this.app.container.make(PlanBackfillService)
    const summary = await service.backfill(this.organisationId)

    this.logger.info(`Plans: ${summary.created} created, ${summary.plansSkipped} already had one.`)
    this.logger.info(
      `School plan settings: ${summary.schoolPlanSettingsCreated} created, ` +
        `${summary.schoolPlanSettingsSkipped} already had one.`
    )
    this.logger.info(
      `Enrollment plans: ${summary.enrollmentPlansCreated} created, ` +
        `${summary.enrollmentPlansSkipped} already had one.`
    )
    if (summary.enrollmentsSkippedNoTerm > 0) {
      this.logger.warning(
        `${summary.enrollmentsSkippedNoTerm} enrolment(s) have no term and were skipped.`
      )
    }

    this.logger.success('Plan backfill complete.')
  }
}
