import { BaseSchema } from '@adonisjs/lucid/schema'
import PlanBackfillService from '#services/plan_backfill_service'

/**
 * The deploy seeding for plans: one active Plan per existing Level that
 * doesn't have one yet (whatever its fee, so every level on sale before the
 * deploy stays on sale under its old public id), each level's
 * school_level_settings mirrored into school_plan_settings, and an
 * enrollment_plans row for every enrolment's term. See
 * app/services/plan_backfill_service.ts (`seedForDeploy`) for the rules.
 *
 * This runs once, on the first deploy. Do not rerun the plan-creating
 * part later: after this phase a level with no plan is deliberately off the
 * website (new levels start at fee 0 with no plan, and an admin may delete an
 * unsold plan), and recreating plans would put those levels on sale. To catch
 * enrolments taken during the deploy window, run `node ace plans:backfill`,
 * which by default creates no plans.
 *
 * WARNING: this migration imports live service code
 * (#services/plan_backfill_service). Any future change to that service must
 * keep `seedForDeploy` working against the schema as it stood at this
 * migration (plans, school_plan_settings, enrollment_plans from 017-019; no
 * purchase_items.plan_id), or the seeding logic must first be frozen into
 * this file. Otherwise a fresh `migration:run` on an empty database breaks.
 */
export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      const service = new PlanBackfillService()
      await service.seedForDeploy(undefined, db)
    })
  }

  async down() {
    // Data backfill only, no schema to reverse. Rows it created may already
    // be relied on (plans sold, enrollment_plans read for usage) — nothing
    // to safely undo here.
  }
}
