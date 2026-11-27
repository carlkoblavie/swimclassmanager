import { BaseSchema } from '@adonisjs/lucid/schema'
import {
  planActivityMerge,
  planCategoryMerge,
  planKeyedMerge,
  planPackEnablement,
  planSkillMerge,
  type MergePlan,
  type MergeRow,
} from '#services/bank_merge_planner'

type Db = Parameters<Parameters<BaseSchema['defer']>[0]>[0]

/**
 * Tables whose rows move from school ownership to organisation ownership.
 * `skill_bank_skills` keeps NULL for global skills.
 */
const BANK_TABLES = [
  'skill_bank_skills',
  'school_skill_bank_families',
  'school_activity_categories',
  'school_activities',
  'school_age_groups',
] as const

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
     * `school_activity_tag_links` only exists on databases that ran the
     * activity tags migrations. Keep its links when activities merge.
     */
    const hasTagLinks = await this.schema.hasTable('school_activity_tag_links')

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
      await this.backfillOrganisations(db)

      await this.mergeFamilies(db)
      const ageGroupPlan = await this.planAgeGroups(db)
      await this.mergeCategories(db)
      await this.mergeSkills(db)
      await this.mergeActivities(db, hasTagLinks)
      await this.mergeAgeGroups(db, ageGroupPlan)
      await this.copyPackEnablement(db)

      await this.assertNoOrphans(db, hasTagLinks)
    })
  }

  async down() {
    throw new Error('Irreversible: banks merged per organisation')
  }

  protected async backfillOrganisations(db: Db) {
    for (const table of BANK_TABLES) {
      await db.rawQuery(
        `UPDATE \`${table}\` SET organisation_id = (SELECT organisation_id FROM schools WHERE schools.id = \`${table}\`.school_id) WHERE school_id IS NOT NULL`
      )
    }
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

  protected async copyPackEnablement(db: Db) {
    const rows = await db
      .from('school_bank_packs')
      .join('schools', 'schools.id', 'school_bank_packs.school_id')
      .select(
        'schools.organisation_id',
        'school_bank_packs.bank_pack_id',
        'school_bank_packs.is_enabled',
        'school_bank_packs.enabled_version',
        'school_bank_packs.last_synced_version'
      )

    const merged = planPackEnablement(
      rows.map((row) => ({
        organisationId: Number(row.organisation_id),
        bankPackId: Number(row.bank_pack_id),
        isEnabled: Boolean(row.is_enabled),
        enabledVersion: String(row.enabled_version),
        lastSyncedVersion:
          row.last_synced_version === null ? null : String(row.last_synced_version),
      }))
    )

    if (merged.length === 0) {
      return
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ')
    await db.table('organisation_bank_packs').multiInsert(
      merged.map((row) => ({
        organisation_id: row.organisationId,
        bank_pack_id: row.bankPackId,
        is_enabled: row.isEnabled,
        enabled_version: row.enabledVersion,
        last_synced_version: row.lastSyncedVersion,
        created_at: now,
        updated_at: null,
      }))
    )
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

  protected async assertNoOrphans(db: Db, hasTagLinks: boolean) {
    const checks: Record<string, string> = {
      'skill_bank_skills owned by a school without an organisation':
        'SELECT count(*) AS total FROM skill_bank_skills WHERE school_id IS NOT NULL AND organisation_id IS NULL',
      'school_skill_bank_families without an organisation':
        'SELECT count(*) AS total FROM school_skill_bank_families WHERE organisation_id IS NULL',
      'school_activity_categories without an organisation':
        'SELECT count(*) AS total FROM school_activity_categories WHERE organisation_id IS NULL',
      'school_activities without an organisation':
        'SELECT count(*) AS total FROM school_activities WHERE organisation_id IS NULL',
      'school_age_groups without an organisation':
        'SELECT count(*) AS total FROM school_age_groups WHERE organisation_id IS NULL',
      'class_skills pointing at a missing skill':
        'SELECT count(*) AS total FROM class_skills cs LEFT JOIN skill_bank_skills s ON s.id = cs.skill_bank_skill_id WHERE s.id IS NULL',
      'lesson_activities pointing at a missing activity':
        'SELECT count(*) AS total FROM lesson_activities la LEFT JOIN school_activities a ON a.id = la.school_activity_id WHERE la.school_activity_id IS NOT NULL AND a.id IS NULL',
      'school_activity_age_groups pointing at a missing age group':
        'SELECT count(*) AS total FROM school_activity_age_groups t LEFT JOIN school_age_groups g ON g.id = t.school_age_group_id WHERE g.id IS NULL',
      'school_activity_age_groups pointing at a missing activity':
        'SELECT count(*) AS total FROM school_activity_age_groups t LEFT JOIN school_activities a ON a.id = t.school_activity_id WHERE a.id IS NULL',
      'school_activity_skill_bank_skills pointing at a missing skill':
        'SELECT count(*) AS total FROM school_activity_skill_bank_skills t LEFT JOIN skill_bank_skills s ON s.id = t.skill_bank_skill_id WHERE s.id IS NULL',
      'school_activity_skill_bank_skills pointing at a missing activity':
        'SELECT count(*) AS total FROM school_activity_skill_bank_skills t LEFT JOIN school_activities a ON a.id = t.school_activity_id WHERE a.id IS NULL',
      'duplicate school_activity_skill_bank_skills pairs':
        'SELECT count(*) AS total FROM (SELECT school_activity_id, skill_bank_skill_id FROM school_activity_skill_bank_skills GROUP BY 1, 2 HAVING count(*) > 1)',
      'school_activities pointing at a missing category':
        'SELECT count(*) AS total FROM school_activities a LEFT JOIN school_activity_categories c ON c.id = a.school_activity_category_id WHERE c.id IS NULL',
      'duplicate skill names per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, name FROM skill_bank_skills WHERE organisation_id IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1)',
      'duplicate skill source keys per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, source_key FROM skill_bank_skills WHERE organisation_id IS NOT NULL AND source_key IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1)',
      'duplicate activity names per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, name FROM school_activities GROUP BY 1, 2 HAVING count(*) > 1)',
      'duplicate activity source keys per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, source_key FROM school_activities WHERE source_key IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1)',
      'duplicate family keys per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, family_key FROM school_skill_bank_families GROUP BY 1, 2 HAVING count(*) > 1)',
      'duplicate category names per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, name FROM school_activity_categories GROUP BY 1, 2 HAVING count(*) > 1)',
      'duplicate age group keys per organisation':
        'SELECT count(*) AS total FROM (SELECT organisation_id, age_group_key FROM school_age_groups GROUP BY 1, 2 HAVING count(*) > 1)',
    }

    if (hasTagLinks) {
      checks['school_activity_tag_links pointing at a missing activity'] =
        'SELECT count(*) AS total FROM school_activity_tag_links t LEFT JOIN school_activities a ON a.id = t.school_activity_id WHERE a.id IS NULL'
    }

    const failures: string[] = []
    for (const [label, sql] of Object.entries(checks)) {
      const result = await db.rawQuery(sql)
      const total = Number(result[0]?.total ?? 0)
      if (total !== 0) {
        failures.push(`${label}: ${total}`)
      }
    }

    if (failures.length > 0) {
      throw new Error(`Bank merge left inconsistent rows:\n${failures.join('\n')}`)
    }
  }
}
