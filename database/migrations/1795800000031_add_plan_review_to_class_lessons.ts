import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * Lesson plan review: an instructor's plan stays a draft until they submit it and a head coach
 * or administrator approves it. Lessons that already have activities were in use before review
 * existed, so they start approved. Also re-syncs role permissions for the new lesson.review key.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('class_lessons', (table) => {
      table.string('plan_status', 20).notNullable().defaultTo('draft')
      table.timestamp('plan_submitted_at').nullable()
      table
        .integer('plan_submitted_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.timestamp('plan_reviewed_at').nullable()
      table
        .integer('plan_reviewed_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.text('plan_review_note').nullable()
    })

    this.defer(async (db) => {
      await db
        .from('class_lessons')
        .whereExists((query) =>
          query
            .from('lesson_activities')
            .whereColumn('lesson_activities.class_lesson_id', 'class_lessons.id')
        )
        .update({ plan_status: 'approved' })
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
      table.dropColumn('plan_status')
      table.dropColumn('plan_submitted_at')
      table.dropColumn('plan_submitted_by_membership_id')
      table.dropColumn('plan_reviewed_at')
      table.dropColumn('plan_reviewed_by_membership_id')
      table.dropColumn('plan_review_note')
    })
  }
}
