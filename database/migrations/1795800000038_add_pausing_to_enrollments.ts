import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * Pausing an enrolment: the learner keeps their plan, stages, credits and anything they owe,
 * but leaves registers and the Dashboard until an administrator resumes them. The return date
 * is optional and only a reminder. Pausing is Administrator-only: re-sync role permissions.
 *
 * Native ALTER TABLE on purpose: knex's SQLite alterTable can rebuild the table, and a
 * rebuild of `enrollments` would cascade-delete stages, bookings and invoice lines.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw('ALTER TABLE enrollments ADD COLUMN paused_at datetime NULL')
    this.schema.raw('ALTER TABLE enrollments ADD COLUMN pause_reason text NULL')
    this.schema.raw('ALTER TABLE enrollments ADD COLUMN resume_on date NULL')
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
    this.schema.raw('ALTER TABLE enrollments DROP COLUMN resume_on')
    this.schema.raw('ALTER TABLE enrollments DROP COLUMN pause_reason')
    this.schema.raw('ALTER TABLE enrollments DROP COLUMN paused_at')
  }
}
