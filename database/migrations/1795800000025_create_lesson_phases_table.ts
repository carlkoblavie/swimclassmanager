import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * The phases a lesson plan runs through (Starter, Introduction, Main, Plenary by default), set
 * per organisation like activity categories. A lesson activity points at its phase and keeps a
 * copy of the phase's name, as it does its category's.
 *
 * Native ALTER TABLE for lesson_activities: knex's alterTable rebuilds the table on SQLite.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('lesson_phases', (table) => {
      table.increments('id')
      table
        .integer('organisation_id')
        .unsigned()
        .notNullable()
        .references('organisations.id')
        .onDelete('CASCADE')
      table.string('name', 60).notNullable()
      table.integer('position').notNullable()
      table.boolean('numbered').notNullable().defaultTo(false)
      table.boolean('is_active').notNullable().defaultTo(true)

      table.index(['organisation_id', 'position'], 'lesson_phases_organisation_position_index')

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.schema.raw(
      'ALTER TABLE lesson_activities ADD COLUMN lesson_phase_id INTEGER NULL REFERENCES lesson_phases(id) ON DELETE SET NULL'
    )
    this.schema.raw('ALTER TABLE lesson_activities ADD COLUMN phase VARCHAR(60) NULL')
  }

  async down() {
    this.schema.raw('ALTER TABLE lesson_activities DROP COLUMN phase')
    this.schema.raw('ALTER TABLE lesson_activities DROP COLUMN lesson_phase_id')
    this.schema.dropTable('lesson_phases')
  }
}
