import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * Agent access: a member connects an AI assistant (a Claude connector) to Swim Class Manager
 * over MCP, signing in with OAuth. Clients register themselves, sign-in codes are one-time, and
 * each connection (grant) acts with its member's permissions until it is revoked. The action log
 * records every change an agent makes. Also re-syncs role permissions for agent.connect.
 *
 * New tables only, so createTable is safe here.
 */
export default class extends BaseSchema {
  async up() {
    // Apps that registered to sign members in (OAuth dynamic client registration). Public clients.
    this.schema.createTable('agent_clients', (table) => {
      table.increments('id')
      table.string('client_id', 64).notNullable().unique()
      table.string('name', 200).notNullable()
      // JSON array of allowed redirect URIs.
      table.text('redirect_uris').notNullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    // One-time sign-in codes, exchanged for a connection within minutes. Only hashes are stored.
    this.schema.createTable('agent_codes', (table) => {
      table.increments('id')
      table.string('code_hash', 64).notNullable().unique()
      table
        .integer('agent_client_id')
        .unsigned()
        .notNullable()
        .references('agent_clients.id')
        .onDelete('CASCADE')
      table
        .integer('membership_id')
        .unsigned()
        .notNullable()
        .references('memberships.id')
        .onDelete('CASCADE')
      table.text('redirect_uri').notNullable()
      table.string('code_challenge', 128).notNullable()
      table.timestamp('expires_at').notNullable()
      table.timestamp('used_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    // A connection: an access token (short-lived) and a refresh token (rotated on use).
    // A null client is a test token made with `node ace agent:token`.
    this.schema.createTable('agent_grants', (table) => {
      table.increments('id')
      table
        .integer('membership_id')
        .unsigned()
        .notNullable()
        .references('memberships.id')
        .onDelete('CASCADE')
      table
        .integer('agent_client_id')
        .unsigned()
        .nullable()
        .references('agent_clients.id')
        .onDelete('CASCADE')
      table.string('name', 200).notNullable()
      table.string('access_token_hash', 64).notNullable().unique()
      table.timestamp('access_expires_at').notNullable()
      table.string('refresh_token_hash', 64).nullable().unique()
      table.timestamp('refresh_expires_at').nullable()
      table.timestamp('last_used_at').nullable()
      table.timestamp('revoked_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    // Every change an agent makes: who, through which connection, what.
    this.schema.createTable('agent_actions', (table) => {
      table.increments('id')
      table
        .integer('agent_grant_id')
        .unsigned()
        .nullable()
        .references('agent_grants.id')
        .onDelete('SET NULL')
      table
        .integer('membership_id')
        .unsigned()
        .notNullable()
        .references('memberships.id')
        .onDelete('CASCADE')
      table.string('tool', 60).notNullable()
      table.text('summary').notNullable()
      table.index(['membership_id', 'created_at'])
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.defer(async (db) => {
      for (const [name, keys] of Object.entries(rolePermissions)) {
        await db
          .from('roles')
          .where('name', name)
          .update({ permissions: JSON.stringify(keys) })
      }
    })
  }

  async down() {
    this.schema.dropTable('agent_actions')
    this.schema.dropTable('agent_grants')
    this.schema.dropTable('agent_codes')
    this.schema.dropTable('agent_clients')
  }
}
