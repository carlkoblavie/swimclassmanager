import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Per-school price/availability override for a Plan — mirrors
 * `school_level_settings`.
 */
export default class extends BaseSchema {
  protected tableName = 'school_plan_settings'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('school_id')
        .unsigned()
        .notNullable()
        .references('schools.id')
        .onDelete('CASCADE')
      table
        .integer('plan_id')
        .unsigned()
        .notNullable()
        .references('plans.id')
        .onDelete('CASCADE')
      table.integer('fee').nullable()
      table.boolean('available').notNullable().defaultTo(true)

      table.unique(['school_id', 'plan_id'], {
        indexName: 'school_plan_settings_school_plan_unique',
      })

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
