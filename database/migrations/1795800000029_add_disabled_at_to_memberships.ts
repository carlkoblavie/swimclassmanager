import { BaseSchema } from '@adonisjs/lucid/schema'

/** A disabled member keeps their history but loses access to the school until re-enabled. */
export default class extends BaseSchema {
  protected tableName = 'memberships'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('disabled_at').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('disabled_at')
    })
  }
}
