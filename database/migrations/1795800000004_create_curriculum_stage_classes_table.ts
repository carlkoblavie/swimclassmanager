import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_stage_classes', (table) => {
      table.increments('id')
      // Denormalised from the stage so "a class appears once per curriculum" is a unique index.
      table
        .integer('curriculum_id')
        .unsigned()
        .notNullable()
        .references('curricula.id')
        .onDelete('CASCADE')
      table
        .integer('curriculum_stage_id')
        .unsigned()
        .notNullable()
        .references('curriculum_stages.id')
        .onDelete('CASCADE')
      table
        .integer('curriculum_class_id')
        .unsigned()
        .notNullable()
        .references('curriculum_classes.id')
        .onDelete('RESTRICT')
      table.integer('position').notNullable()

      table.unique(['curriculum_id', 'curriculum_class_id'], {
        indexName: 'curriculum_stage_classes_curriculum_class_unique',
      })
      table.index(
        ['curriculum_stage_id', 'position'],
        'curriculum_stage_classes_stage_position_index'
      )

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_stage_classes')
  }
}
