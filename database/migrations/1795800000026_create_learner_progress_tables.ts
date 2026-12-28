import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * What staff record about each learner through a cycle, each owned by one role:
 * - learner_reflections: the teacher's strong points, weak points and next focus per lesson.
 * - learner_comments: the head coach's running comment per learner per cycle.
 * - learner_assessments: the teacher's end-of-cycle skill scores for the learner's stage, then
 *   the head coach's decision to advance or repeat.
 * - parent_follow_ups: the emails the deck supervisor sends when a learner keeps missing lessons.
 *
 * Also re-syncs role permissions: attendance moves to the deck supervisor, and the new
 * reflect/comment/assess/place/follow-up permissions go to their roles.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('learner_reflections', (table) => {
      table.increments('id')
      table
        .integer('class_lesson_id')
        .unsigned()
        .notNullable()
        .references('class_lessons.id')
        .onDelete('CASCADE')
      table
        .integer('learner_id')
        .unsigned()
        .notNullable()
        .references('learners.id')
        .onDelete('CASCADE')
      table
        .integer('author_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.text('strong_points').nullable()
      table.text('weak_points').nullable()
      table.text('next_focus').nullable()
      table.unique(['class_lesson_id', 'learner_id'])
      table.index(['learner_id'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.schema.createTable('learner_comments', (table) => {
      table.increments('id')
      table
        .integer('learner_id')
        .unsigned()
        .notNullable()
        .references('learners.id')
        .onDelete('CASCADE')
      table.integer('term_id').unsigned().notNullable().references('terms.id').onDelete('CASCADE')
      table
        .integer('author_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.text('body').notNullable()
      table.unique(['learner_id', 'term_id'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.schema.createTable('learner_assessments', (table) => {
      table.increments('id')
      table
        .integer('learner_id')
        .unsigned()
        .notNullable()
        .references('learners.id')
        .onDelete('CASCADE')
      table.integer('term_id').unsigned().notNullable().references('terms.id').onDelete('CASCADE')
      table
        .integer('level_stage_id')
        .unsigned()
        .notNullable()
        .references('level_stages.id')
        .onDelete('CASCADE')
      // { "<levelStageSkillId>": 0 | 1 | 2 }
      table.text('scores').notNullable()
      table.integer('total').notNullable()
      table.integer('max_total').notNullable()
      table.timestamp('submitted_at').nullable()
      table
        .integer('submitted_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.string('decision', 20).nullable()
      table
        .integer('next_level_stage_id')
        .unsigned()
        .nullable()
        .references('level_stages.id')
        .onDelete('SET NULL')
      table.timestamp('confirmed_at').nullable()
      table
        .integer('confirmed_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.unique(['learner_id', 'term_id', 'level_stage_id'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.schema.createTable('parent_follow_ups', (table) => {
      table.increments('id')
      table
        .integer('learner_id')
        .unsigned()
        .notNullable()
        .references('learners.id')
        .onDelete('CASCADE')
      table
        .integer('last_absent_lesson_id')
        .unsigned()
        .notNullable()
        .references('class_lessons.id')
        .onDelete('CASCADE')
      table
        .integer('sent_by_membership_id')
        .unsigned()
        .nullable()
        .references('memberships.id')
        .onDelete('SET NULL')
      table.integer('missed_lessons').notNullable()
      table.string('recipient_email', 254).notNullable()
      table.string('subject', 200).notNullable()
      table.text('body').notNullable()
      table.index(['learner_id'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.defer(async (db) => {
      for (const [name, keys] of Object.entries(rolePermissions)) {
        await db.from('roles').where('name', name).update({ permissions: JSON.stringify(keys) })
      }
    })
  }

  async down() {
    this.schema.dropTable('parent_follow_ups')
    this.schema.dropTable('learner_assessments')
    this.schema.dropTable('learner_comments')
    this.schema.dropTable('learner_reflections')
  }
}
