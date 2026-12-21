import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A purchase item now records which plan was bought, alongside the existing
 * level snapshot. Both are nullable: items bought before plans existed, and
 * items for a level that still has no plan, carry no plan.
 *
 * `plan_name` is a snapshot (like `level_name`) so the item reads the same
 * after a plan is renamed. `plan_id` is RESTRICT on delete, matching
 * `level_id` here and `enrollment_plans.plan_id`: a plan that has been sold
 * is retired with `is_active = false`, never hard-deleted.
 */
export default class extends BaseSchema {
  protected tableName = 'purchase_items'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('plan_id').unsigned().nullable().references('plans.id').onDelete('RESTRICT')
      table.string('plan_name').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropForeign(['plan_id'])
      table.dropColumn('plan_id')
      table.dropColumn('plan_name')
    })
  }
}
