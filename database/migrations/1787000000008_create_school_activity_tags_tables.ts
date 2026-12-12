import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('school_activity_tags', (table) => {
      table.increments('id')
      table
        .integer('school_id')
        .unsigned()
        .notNullable()
        .references('schools.id')
        .onDelete('CASCADE')
      table.string('name').notNullable()
      table.integer('position').notNullable()
      table.boolean('is_active').notNullable().defaultTo(true)

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.schema.createTable('school_activity_tag_links', (table) => {
      table.increments('id')
      table
        .integer('school_activity_id')
        .unsigned()
        .notNullable()
        .references('school_activities.id')
        .onDelete('CASCADE')
      table
        .integer('school_activity_tag_id')
        .unsigned()
        .notNullable()
        .references('school_activity_tags.id')
        .onDelete('CASCADE')

      table.unique(['school_activity_id', 'school_activity_tag_id'], {
        indexName: 'school_activity_tag_links_unique',
      })
    })
  }

  async down() {
    this.schema.dropTable('school_activity_tag_links')
    this.schema.dropTable('school_activity_tags')
  }
}
