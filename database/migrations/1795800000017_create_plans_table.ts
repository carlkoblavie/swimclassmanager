import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A Plan is what's sold: a price and a lesson allowance for one cycle, scoped
 * to an organisation and anchored to the Level (cohort) it delivers against.
 * `legacy_level_public_id` records the level id the website already sends for
 * this plan, so purchases made against the old per-plan levels can be mapped
 * onto the new plan without breaking the live store.
 */
export default class extends BaseSchema {
  protected tableName = 'plans'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table.uuid('public_id').notNullable().unique()
      table
        .integer('organisation_id')
        .unsigned()
        .notNullable()
        .references('organisations.id')
        .onDelete('CASCADE')
      table
        .integer('level_id')
        .unsigned()
        .notNullable()
        .references('levels.id')
        .onDelete('RESTRICT')
      table.string('name').notNullable()
      table.text('description').nullable()
      table.integer('lessons_per_cycle').notNullable()
      table.integer('default_fee').notNullable() // minor units, GHS
      table.integer('position').notNullable()
      table.boolean('is_active').notNullable().defaultTo(true)
      table.uuid('legacy_level_public_id').nullable().unique()

      table.index('organisation_id', 'plans_organisation_id_index')
      table.index('level_id', 'plans_level_id_index')

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
