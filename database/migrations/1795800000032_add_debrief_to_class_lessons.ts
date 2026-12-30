import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * The instructor's comment on how a lesson went: the good, the bad and the ugly. Also re-syncs
 * role permissions for the new lesson.debrief key.
 */
export default class extends BaseSchema {
  async up() {
    // Native ALTER TABLE, not alterTable: see 1795800000031.
    for (const column of [
      'debrief_good TEXT NULL',
      'debrief_bad TEXT NULL',
      'debrief_ugly TEXT NULL',
      'debrief_by_membership_id INTEGER NULL REFERENCES memberships(id) ON DELETE SET NULL',
      'debriefed_at DATETIME NULL',
    ]) {
      this.schema.raw(`ALTER TABLE class_lessons ADD COLUMN ${column}`)
    }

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
    for (const column of [
      'debriefed_at',
      'debrief_by_membership_id',
      'debrief_ugly',
      'debrief_bad',
      'debrief_good',
    ]) {
      this.schema.raw(`ALTER TABLE class_lessons DROP COLUMN ${column}`)
    }
  }
}
