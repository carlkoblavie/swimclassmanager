import { BaseSchema } from '@adonisjs/lucid/schema'
import {
  BANK_TABLES,
  assertBankConsistency,
  backfillBankOrganisations,
  mergeBankDuplicates,
} from '#services/bank_ownership_migration'

/**
 * Step 1 of moving banks to organisations: add `organisation_id`, backfill it
 * from `schools.organisation_id`, merge duplicate rows inside each organisation,
 * repoint every reference to the survivors and copy pack enablement into
 * `organisation_bank_packs` (see `mergeBankDuplicates` in
 * app/services/bank_ownership_migration.ts).
 *
 * The `school_id` columns are dropped by the next migration.
 */
export default class extends BaseSchema {
  async up() {
    /**
     * Plain `ADD COLUMN ... REFERENCES` keeps SQLite from rebuilding the
     * tables (knex rebuilds a table to add a foreign key, and a rebuild inside
     * this transaction would fire the ON DELETE actions of referencing tables).
     */
    for (const table of BANK_TABLES) {
      this.schema.raw(
        `ALTER TABLE \`${table}\` ADD COLUMN \`organisation_id\` integer NULL REFERENCES \`organisations\` (\`id\`) ON DELETE CASCADE`
      )
    }

    this.schema.createTable('organisation_bank_packs', (table) => {
      table.increments('id')
      table
        .integer('organisation_id')
        .unsigned()
        .notNullable()
        .references('organisations.id')
        .onDelete('CASCADE')
      table
        .integer('bank_pack_id')
        .unsigned()
        .notNullable()
        .references('bank_packs.id')
        .onDelete('CASCADE')
      table.string('enabled_version').notNullable()
      table.string('last_synced_version').nullable()
      table.boolean('is_enabled').notNullable().defaultTo(true)

      table.unique(['organisation_id', 'bank_pack_id'], {
        indexName: 'organisation_bank_packs_organisation_pack_unique',
      })

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.defer(async (db) => {
      await backfillBankOrganisations(db)
      await mergeBankDuplicates(db)
      await assertBankConsistency(db)
    })
  }

  async down() {
    throw new Error('Irreversible: banks merged per organisation')
  }
}
