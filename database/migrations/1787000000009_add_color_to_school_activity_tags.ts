import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'school_activity_tags'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('color').notNullable().defaultTo('blue')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('color')
    })
  }
}
