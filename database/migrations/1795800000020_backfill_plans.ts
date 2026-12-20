import { BaseSchema } from '@adonisjs/lucid/schema'
import PlanBackfillService from '#services/plan_backfill_service'

/**
 * Seeds one Plan per existing Level that doesn't have one yet, mirrors each
 * level's school_level_settings into school_plan_settings, and gives every
 * enrolment an enrollment_plans row for its term — see
 * app/services/plan_backfill_service.ts for the rules. Idempotent: safe to
 * run again after data changes (e.g. once named plans replace these generic
 * ones for some levels).
 */
export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      const service = new PlanBackfillService()
      await service.backfill(undefined, db)
    })
  }

  async down() {
    // Data backfill only, no schema to reverse. Rows it created may already
    // be relied on (plans sold, enrollment_plans read for usage) — nothing
    // to safely undo here.
  }
}
