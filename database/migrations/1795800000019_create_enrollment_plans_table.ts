import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Each cycle's plan for an enrolment is its own row: one enrolment accrues
 * one `enrollment_plans` row per term as it renews, upgrades, or downgrades.
 * `price` / `currency` / `lessons_allowed` are a snapshot at purchase time, so
 * later plan changes don't rewrite history.
 */
export default class extends BaseSchema {
  protected tableName = 'enrollment_plans'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('enrollment_id')
        .unsigned()
        .notNullable()
        .references('enrollments.id')
        .onDelete('CASCADE')
      table
        .integer('term_id')
        .unsigned()
        .notNullable()
        .references('terms.id')
        .onDelete('RESTRICT')
      table
        .integer('plan_id')
        .unsigned()
        .notNullable()
        .references('plans.id')
        .onDelete('RESTRICT')
      table.integer('price').notNullable() // minor units, snapshot at purchase
      table.string('currency').notNullable().defaultTo('GHS')
      table.integer('lessons_allowed').notNullable() // snapshot at purchase
      table
        .integer('purchase_item_id')
        .unsigned()
        .nullable()
        .references('purchase_items.id')
        .onDelete('SET NULL')

      table.unique(['enrollment_id', 'term_id'], {
        indexName: 'enrollment_plans_enrollment_term_unique',
      })
      table.index('plan_id', 'enrollment_plans_plan_id_index')

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
