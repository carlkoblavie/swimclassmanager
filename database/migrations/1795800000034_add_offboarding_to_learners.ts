import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Offboarding: a learner who leaves the school keeps their record and history, with when
 * they left and why.
 *
 * Native ALTER TABLE on purpose: knex's SQLite alterTable can rebuild the table, and a
 * rebuild of `learners` would cascade-delete their enrolments, attendance and reflections.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw('ALTER TABLE learners ADD COLUMN offboarded_at datetime NULL')
    this.schema.raw('ALTER TABLE learners ADD COLUMN offboard_reason text NULL')
  }

  async down() {
    this.schema.raw('ALTER TABLE learners DROP COLUMN offboard_reason')
    this.schema.raw('ALTER TABLE learners DROP COLUMN offboarded_at')
  }
}
