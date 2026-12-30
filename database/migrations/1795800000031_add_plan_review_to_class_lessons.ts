import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * Lesson plan review: an instructor's plan stays a draft until they submit it and a head coach
 * or administrator approves it. Lessons that already have activities were in use before review
 * existed, so they start approved. Also re-syncs role permissions for the new lesson.review key.
 */
export default class extends BaseSchema {
  async up() {
    // Native ALTER TABLE: knex's alterTable rebuilds class_lessons on SQLite to add the foreign
    // keys, and dropping the old table cascades into lesson activities, attendance and bookings.
    for (const column of [
      `plan_status VARCHAR(20) NOT NULL DEFAULT 'draft'`,
      'plan_submitted_at DATETIME NULL',
      'plan_submitted_by_membership_id INTEGER NULL REFERENCES memberships(id) ON DELETE SET NULL',
      'plan_reviewed_at DATETIME NULL',
      'plan_reviewed_by_membership_id INTEGER NULL REFERENCES memberships(id) ON DELETE SET NULL',
      'plan_review_note TEXT NULL',
    ]) {
      this.schema.raw(`ALTER TABLE class_lessons ADD COLUMN ${column}`)
    }

    // Every step of a plan's review, so the history survives later edits.
    this.schema.createTable('lesson_plan_reviews', (table) => {
      table.increments('id')
      table
        .integer('class_lesson_id')
        .unsigned()
        .notNullable()
        .references('class_lessons.id')
        .onDelete('CASCADE')
      table
        .integer('membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.string('action', 20).notNullable()
      table.text('note').nullable()
      table.index(['class_lesson_id'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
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
    this.schema.dropTable('lesson_plan_reviews')
    for (const column of [
      'plan_review_note',
      'plan_reviewed_by_membership_id',
      'plan_reviewed_at',
      'plan_submitted_by_membership_id',
      'plan_submitted_at',
      'plan_status',
    ]) {
      this.schema.raw(`ALTER TABLE class_lessons DROP COLUMN ${column}`)
    }
  }
}
