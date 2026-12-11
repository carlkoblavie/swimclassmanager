import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Curricula get an author-chosen order. Existing curricula keep the order they
 * were created in, numbered 1..n within each organisation.
 */
export default class extends BaseSchema {
  protected tableName = 'curricula'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('position').notNullable().defaultTo(0)
      table.index(['organisation_id', 'position'], 'curricula_organisation_position_index')
    })

    this.defer(async (db) => {
      const rows = await db.from(this.tableName).select('id', 'organisation_id').orderBy('id')
      const next = new Map<number, number>()
      for (const row of rows) {
        const position = (next.get(row.organisation_id) ?? 0) + 1
        next.set(row.organisation_id, position)
        await db.from(this.tableName).where('id', row.id).update({ position })
      }
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(['organisation_id', 'position'], 'curricula_organisation_position_index')
      table.dropColumn('position')
    })
  }
}
