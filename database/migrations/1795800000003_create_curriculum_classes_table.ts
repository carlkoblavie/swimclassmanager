import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_classes', (table) => {
      table.increments('id')
      table
        .integer('organisation_id')
        .unsigned()
        .notNullable()
        .references('organisations.id')
        .onDelete('CASCADE')
      table.string('name').notNullable()
      table.integer('duration_minutes').notNullable()
      table.text('main_objective').nullable()

      table.unique(['organisation_id', 'name'], {
        indexName: 'curriculum_classes_organisation_name_unique',
      })

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_classes')
  }
}
