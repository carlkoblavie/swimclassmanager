import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Renewals: a learner's enrolment is billed on a new invoice each cycle, so one enrolment can
 * appear on several purchases. The unique index becomes a plain one.
 *
 * Native DROP/CREATE INDEX on purpose: knex's SQLite alterTable can rebuild the table, and a
 * rebuild of `purchase_items` would cascade-delete the enrolment plans that point at it.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw('DROP INDEX IF EXISTS purchase_items_enrollment_id_unique')
    this.schema.raw(
      'CREATE INDEX IF NOT EXISTS purchase_items_enrollment_id_index ON purchase_items (enrollment_id)'
    )
  }

  async down() {
    this.schema.raw('DROP INDEX IF EXISTS purchase_items_enrollment_id_index')
    this.schema.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS purchase_items_enrollment_id_unique ON purchase_items (enrollment_id)'
    )
  }
}
