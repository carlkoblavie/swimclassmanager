import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * Incident reports: what happened at a lesson (an injury, a near miss, behaviour, a safety
 * issue), filed by deck supervisors and instructors and reviewed by admins and head coaches.
 * Also re-syncs role permissions for the new incident keys.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('incident_reports', (table) => {
      table.increments('id')
      table
        .integer('school_id')
        .unsigned()
        .notNullable()
        .references('schools.id')
        .onDelete('CASCADE')
      table
        .integer('class_lesson_id')
        .unsigned()
        .notNullable()
        .references('class_lessons.id')
        .onDelete('CASCADE')
      table
        .integer('learner_id')
        .unsigned()
        .nullable()
        .references('learners.id')
        .onDelete('SET NULL')
      table.string('kind', 20).notNullable()
      table.string('occurred_time', 5).nullable()
      table.text('what_happened').notNullable()
      table.text('action_taken').nullable()
      table.boolean('parent_informed').notNullable().defaultTo(false)
      table
        .integer('reported_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.timestamp('reviewed_at').nullable()
      table
        .integer('reviewed_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.index(['school_id', 'reviewed_at'])
      table.index(['learner_id'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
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
    this.schema.dropTable('incident_reports')
  }
}
