import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_class_goals', (table) => {
      table.increments('id')
      table
        .integer('curriculum_class_id')
        .unsigned()
        .notNullable()
        .references('curriculum_classes.id')
        .onDelete('CASCADE')
      table.text('text').notNullable()
      table.integer('position').notNullable()

      table.index(
        ['curriculum_class_id', 'position'],
        'curriculum_class_goals_class_position_index'
      )

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_class_goals')
  }
}
