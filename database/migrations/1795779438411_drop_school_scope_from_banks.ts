import { BaseSchema } from '@adonisjs/lucid/schema'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import {
  assertBankConsistency,
  backfillBankOrganisations,
  mergeBankDuplicates,
} from '#services/bank_ownership_migration'

/**
 * Step 2 of moving banks to organisations: drop the `school_id` scope from the
 * bank tables, require `organisation_id` (except on `skill_bank_skills`, where
 * NULL marks a global skill), add the organisation indexes and drop
 * `school_bank_packs`.
 *
 * SQLite cannot drop a column with a foreign key or change nullability in
 * place, so knex rebuilds each table (create copy, copy rows, drop original,
 * rename). With foreign keys enforced, dropping the original fires the
 * ON DELETE actions of every referencing table (class_skills, lesson_activities,
 * the activity link tables) and would wipe or block them. `PRAGMA foreign_keys`
 * cannot change inside a transaction, so this migration manages its own: turn
 * enforcement off, run every rebuild in one transaction, check the foreign keys
 * with `PRAGMA foreign_key_check` before committing, then turn enforcement on.
 */
export default class extends BaseSchema {
  static disableTransactions = true

  async up() {
    this.defer(async (db) => {
      await db.rawQuery('PRAGMA foreign_keys = OFF')

      try {
        await db.transaction(async (trx) => {
          const [pragma] = await trx.rawQuery('PRAGMA foreign_keys')
          if (Number(pragma?.foreign_keys) !== 0) {
            throw new Error('Foreign key enforcement must be off before rebuilding bank tables')
          }

          /**
           * The old release keeps running between this migration and the
           * previous one, writing bank rows with `school_id` and no
           * `organisation_id`, and changing `school_bank_packs`. Bring those
           * writes across before `school_id` goes: a skill left with a NULL
           * organisation would otherwise become a global skill. A school
           * whose rows were merged away gets default families, age groups and
           * categories re-seeded by the old release on its next visit, so
           * merge again: new rows that duplicate merged ones fold into them
           * (a no-op when nothing was written).
           */
          await backfillBankOrganisations(trx)
          await mergeBankDuplicates(trx)
          await assertBankConsistency(trx)

          await this.dropSchoolScope(trx)
          await this.addOrganisationIndexes(trx)
          await trx.schema.dropTable('school_bank_packs')

          const violations = await trx.rawQuery('PRAGMA foreign_key_check')
          if (violations.length > 0) {
            throw new Error(`Foreign key violations after rebuild: ${JSON.stringify(violations)}`)
          }
        })
      } finally {
        await db.rawQuery('PRAGMA foreign_keys = ON')
      }
    })
  }

  async down() {
    throw new Error('Irreversible: banks merged per organisation')
  }

  protected async dropSchoolScope(trx: TransactionClientContract) {
    await trx.schema.alterTable('skill_bank_skills', (table) => {
      table.dropUnique(['school_id', 'name'], 'skill_bank_skills_school_name_unique')
      table.dropUnique(['school_id', 'source_key'], 'skill_bank_skills_school_source_key_unique')
      table.dropIndex(['school_id', 'family'], 'skill_bank_skills_school_family_index')
    })
    await trx.schema.alterTable('school_skill_bank_families', (table) => {
      table.dropUnique(['school_id', 'family_key'], 'school_skill_bank_families_school_key_unique')
    })
    await trx.schema.alterTable('school_activity_categories', (table) => {
      table.dropUnique(['school_id', 'name'], 'school_activity_categories_school_name_unique')
    })
    await trx.schema.alterTable('school_activities', (table) => {
      table.dropUnique(['school_id', 'name'], 'school_activities_school_name_unique')
      table.dropUnique(['school_id', 'source_key'], 'school_activities_school_source_key_unique')
      table.dropIndex(['school_id', 'source_type'], 'school_activities_school_source_type_index')
    })
    await trx.schema.alterTable('school_age_groups', (table) => {
      table.dropUnique(['school_id', 'age_group_key'], 'school_age_groups_school_key_unique')
    })

    for (const tableName of [
      'skill_bank_skills',
      'school_skill_bank_families',
      'school_activity_categories',
      'school_activities',
      'school_age_groups',
    ]) {
      await trx.schema.alterTable(tableName, (table) => {
        table.dropColumn('school_id')
      })
    }

    for (const tableName of [
      'school_skill_bank_families',
      'school_activity_categories',
      'school_activities',
      'school_age_groups',
    ]) {
      await trx.schema.alterTable(tableName, (table) => {
        table.dropNullable('organisation_id')
      })
    }
  }

  protected async addOrganisationIndexes(trx: TransactionClientContract) {
    await trx.schema.alterTable('skill_bank_skills', (table) => {
      table.unique(['organisation_id', 'name'], {
        indexName: 'skill_bank_skills_organisation_name_unique',
      })
      table.unique(['organisation_id', 'source_key'], {
        indexName: 'skill_bank_skills_organisation_source_key_unique',
      })
      table.index(['organisation_id', 'family'], 'skill_bank_skills_organisation_family_index')
    })
    await trx.schema.alterTable('school_skill_bank_families', (table) => {
      table.unique(['organisation_id', 'family_key'], {
        indexName: 'school_skill_bank_families_organisation_key_unique',
      })
    })
    await trx.schema.alterTable('school_activity_categories', (table) => {
      table.unique(['organisation_id', 'name'], {
        indexName: 'school_activity_categories_organisation_name_unique',
      })
    })
    await trx.schema.alterTable('school_activities', (table) => {
      table.unique(['organisation_id', 'name'], {
        indexName: 'school_activities_organisation_name_unique',
      })
      table.unique(['organisation_id', 'source_key'], {
        indexName: 'school_activities_organisation_source_key_unique',
      })
      table.index(
        ['organisation_id', 'source_type'],
        'school_activities_organisation_source_type_index'
      )
    })
    await trx.schema.alterTable('school_age_groups', (table) => {
      table.unique(['organisation_id', 'age_group_key'], {
        indexName: 'school_age_groups_organisation_key_unique',
      })
    })
  }
}
