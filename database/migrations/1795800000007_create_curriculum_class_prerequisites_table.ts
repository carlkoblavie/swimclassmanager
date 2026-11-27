import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_class_prerequisites', (table) => {
      table.increments('id')
      table
        .integer('curriculum_class_id')
        .unsigned()
        .notNullable()
        .references('curriculum_classes.id')
        .onDelete('CASCADE')
      table
        .integer('prerequisite_class_id')
        .unsigned()
        .notNullable()
        .references('curriculum_classes.id')
        .onDelete('RESTRICT')

      table.unique(['curriculum_class_id', 'prerequisite_class_id'], {
        indexName: 'curriculum_class_prerequisites_pair_unique',
      })
      table.check(
        '?? <> ??',
        ['curriculum_class_id', 'prerequisite_class_id'],
        'curriculum_class_prerequisites_not_self'
      )

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_class_prerequisites')
  }
}
