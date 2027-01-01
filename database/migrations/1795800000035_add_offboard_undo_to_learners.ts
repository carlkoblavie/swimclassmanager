import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * What offboarding a learner changed (enrolments, lesson bookings, whether it closed the
 * sign-up), as JSON, so "Undo offboarding" can put exactly that back. Offboarding and its
 * undo become Administrator-only: re-sync role permissions.
 *
 * Native ALTER TABLE on purpose: knex's SQLite alterTable can rebuild the table, and a
 * rebuild of `learners` would cascade-delete their enrolments, attendance and reflections.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw('ALTER TABLE learners ADD COLUMN offboard_undo text NULL')
    this.defer(async (db) => {
      for (const [name, keys] of Object.entries(rolePermissions)) {
        await db
          .from('roles')
          .where('name', name)
          .update({ permissions: JSON.stringify(keys) })
      }
    })
  }

  async down() {
    this.schema.raw('ALTER TABLE learners DROP COLUMN offboard_undo')
  }
}
