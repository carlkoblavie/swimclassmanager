import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Previews an agent shows the member before it changes anything. The change runs only when the
 * agent comes back with the preview's id and the same request, once, before it expires.
 *
 * A new table only, so createTable is safe here.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('agent_previews', (table) => {
      table.increments('id')
      table.string('public_id', 40).notNullable().unique()
      table
        .integer('agent_grant_id')
        .unsigned()
        .notNullable()
        .references('agent_grants.id')
        .onDelete('CASCADE')
      table.string('tool', 60).notNullable()
      // SHA-256 of the tool's arguments, so a confirmation can't run a different request.
      table.string('request_hash', 64).notNullable()
      table.timestamp('expires_at').notNullable()
      table.timestamp('used_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('agent_previews')
  }
}
