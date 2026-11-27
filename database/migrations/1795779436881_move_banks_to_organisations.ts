import { BaseSchema } from '@adonisjs/lucid/schema'
import {
  planActivityMerge,
  planCategoryMerge,
  planKeyedMerge,
  planSkillMerge,
  type MergePlan,
  type MergeRow,
} from '#services/bank_merge_planner'
import {
  BANK_TABLES,
  assertBankConsistency,
  backfillBankOrganisations,
  syncOrganisationBankPacks,
} from '#services/bank_ownership_migration'

type Db = Parameters<Parameters<BaseSchema['defer']>[0]>[0]

/**
 * Step 1 of moving banks to organisations: add `organisation_id`, backfill it
 * from `schools.organisation_id`, merge duplicate rows inside each organisation
 * (see app/services/bank_merge_planner.ts for the rules), repoint every reference
 * to the survivors and copy pack enablement into `organisation_bank_packs`.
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
      /**
       * `school_activity_tag_links` only exists on databases that ran the
       * activity tags migrations. Keep its links when activities merge.
       */
      const hasTagLinks = await db.schema.hasTable('school_activity_tag_links')

      await backfillBankOrganisations(db)

      await this.mergeFamilies(db)
      const ageGroupPlan = await this.planAgeGroups(db)
      await this.mergeCategories(db)
      await this.mergeSkills(db)
      await this.mergeActivities(db, hasTagLinks)
      await this.mergeAgeGroups(db, ageGroupPlan)
      await syncOrganisationBankPacks(db)

      await assertBankConsistency(db)
    })
  }

  async down() {
    throw new Error('Irreversible: banks merged per organisation')
  }

  protected async mergeFamilies(db: Db) {
    const rows = await db
      .from('school_skill_bank_families')
      .select('id', 'organisation_id', 'family_key', 'is_active')

    const plan = planKeyedMerge(
      rows.map((row) => ({
        id: Number(row.id),
        organisationId: Number(row.organisation_id),
        key: String(row.family_key),
        isActive: Boolean(row.is_active),
      }))
    )

    await this.deleteMergedAway(db, 'school_skill_bank_families', plan)
  }

  protected async planAgeGroups(db: Db) {
    const rows = await db
      .from('school_age_groups')
      .select('id', 'organisation_id', 'age_group_key', 'is_active')

    return planKeyedMerge(
      rows.map((row) => ({
        id: Number(row.id),
        organisationId: Number(row.organisation_id),
        key: String(row.age_group_key),
        isActive: Boolean(row.is_active),
      }))
    )
  }

  protected async mergeAgeGroups(db: Db, plan: MergePlan) {
    await this.repoint(db, 'school_activity_age_groups', 'school_age_group_id', plan, {
      pairColumn: 'school_activity_id',
    })
    await this.deleteMergedAway(db, 'school_age_groups', plan)
  }

  protected async mergeCategories(db: Db) {
    const rows = await db
      .from('school_activity_categories')
      .select('id', 'organisation_id', 'name', 'is_active')

    const plan = planCategoryMerge(
      rows.map((row) => ({
        id: Number(row.id),
        organisationId: Number(row.organisation_id),
        name: String(row.name),
        isActive: Boolean(row.is_active),
      }))
    )

    await this.repoint(db, 'school_activities', 'school_activity_category_id', plan)
    await this.deleteMergedAway(db, 'school_activity_categories', plan)
  }

  protected async mergeSkills(db: Db) {
    const rows = await db
      .from('skill_bank_skills')
      .whereNotNull('organisation_id')
      .select(
        'id',
        'organisation_id',
        'name',
        'source_key',
        'source_type',
        'source_version',
        'is_active'
      )

    const plan = planSkillMerge(rows.map((row) => this.toIdentityRow(row)))

    await this.repoint(db, 'class_skills', 'skill_bank_skill_id', plan, {
      pairColumn: 'swimming_class_id',
    })
    await this.repoint(db, 'school_activity_skill_bank_skills', 'skill_bank_skill_id', plan, {
      pairColumn: 'school_activity_id',
    })
    await this.deleteMergedAway(db, 'skill_bank_skills', plan)
  }

  protected async mergeActivities(db: Db, hasTagLinks: boolean) {
    const rows = await db
      .from('school_activities')
      .select(
        'id',
        'organisation_id',
        'name',
        'source_key',
        'source_type',
        'source_version',
        'is_active'
      )

    const plan = planActivityMerge(rows.map((row) => this.toIdentityRow(row)))

    await this.repoint(db, 'lesson_activities', 'school_activity_id', plan)
    await this.repoint(db, 'school_activity_age_groups', 'school_activity_id', plan, {
      pairColumn: 'school_age_group_id',
    })
    await this.repoint(db, 'school_activity_skill_bank_skills', 'school_activity_id', plan, {
      pairColumn: 'skill_bank_skill_id',
    })
    if (hasTagLinks) {
      await this.repoint(db, 'school_activity_tag_links', 'school_activity_id', plan, {
        pairColumn: 'school_activity_tag_id',
      })
    }
    await this.deleteMergedAway(db, 'school_activities', plan)
  }

  protected toIdentityRow(row: Record<string, any>): MergeRow {
    return {
      id: Number(row.id),
      organisationId: Number(row.organisation_id),
      name: String(row.name),
      sourceKey: row.source_key ?? null,
      sourceType: String(row.source_type),
      sourceVersion: row.source_version ?? null,
      isActive: Boolean(row.is_active),
    }
  }

  /**
   * Points `column` at each survivor. With `pairColumn`, link rows that
   * would duplicate an existing (pair, survivor) row are deleted first.
   */
  protected async repoint(
    db: Db,
    table: string,
    column: string,
    plan: MergePlan,
    options: { pairColumn?: string } = {}
  ) {
    for (const [mergedId, survivorId] of plan.survivorOf) {
      if (options.pairColumn) {
        await db
          .from(table)
          .where(column, mergedId)
          .whereIn(
            options.pairColumn,
            db.from(table).where(column, survivorId).select(options.pairColumn)
          )
          .delete()
      }

      await db
        .from(table)
        .where(column, mergedId)
        .update({ [column]: survivorId })
    }
  }

  protected async deleteMergedAway(db: Db, table: string, plan: MergePlan) {
    const mergedIds = [...plan.survivorOf.keys()]
    if (mergedIds.length > 0) {
      await db.from(table).whereIn('id', mergedIds).delete()
    }
    if (plan.reactivate.length > 0) {
      await db.from(table).whereIn('id', plan.reactivate).update({ is_active: true })
    }
  }
}
