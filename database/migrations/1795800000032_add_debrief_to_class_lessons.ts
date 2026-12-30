import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * The instructor's comment on how a lesson went: the good, the bad and the ugly. Also re-syncs
 * role permissions for the new lesson.debrief key.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('class_lessons', (table) => {
      table.text('debrief_good').nullable()
      table.text('debrief_bad').nullable()
      table.text('debrief_ugly').nullable()
      table
        .integer('debrief_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.timestamp('debriefed_at').nullable()
    })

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
    this.schema.alterTable('class_lessons', (table) => {
      table.dropColumn('debrief_good')
      table.dropColumn('debrief_bad')
      table.dropColumn('debrief_ugly')
      table.dropColumn('debrief_by_membership_id')
      table.dropColumn('debriefed_at')
    })
  }
}
