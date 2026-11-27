import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_stages', (table) => {
      table.increments('id')
      table
        .integer('curriculum_id')
        .unsigned()
        .notNullable()
        .references('curricula.id')
        .onDelete('CASCADE')
      table.string('name').notNullable()
      table.integer('position').notNullable()

      table.index(['curriculum_id', 'position'], 'curriculum_stages_curriculum_position_index')

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_stages')
  }
}
