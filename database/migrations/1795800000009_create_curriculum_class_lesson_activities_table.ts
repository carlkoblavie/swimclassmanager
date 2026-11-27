import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_class_lesson_activities', (table) => {
      table.increments('id')
      table
        .integer('curriculum_class_lesson_id')
        .unsigned()
        .notNullable()
        .references('curriculum_class_lessons.id')
        .onDelete('CASCADE')
      table
        .integer('school_activity_id')
        .unsigned()
        .notNullable()
        .references('school_activities.id')
        .onDelete('RESTRICT')
      table.integer('position').notNullable()

      table.index(
        ['curriculum_class_lesson_id', 'position'],
        'curriculum_class_lesson_activities_lesson_position_index'
      )

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_class_lesson_activities')
  }
}
