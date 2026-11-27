import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import {
  planActivityMerge,
  planCategoryMerge,
  planKeyedMerge,
  planPackEnablement,
  planSkillMerge,
  type MergePlan,
  type MergeRow,
} from '#services/bank_merge_planner'

/**
 * Shared steps of the two migrations that move banks from schools to
 * organisations (database/migrations/*_move_banks_to_organisations.ts and
 * *_drop_school_scope_from_banks.ts). Both run backfill, merge and checks
 * while `school_id` still exists: the first migration once, the second again
 * before dropping `school_id`, because the old release keeps writing
 * school-scoped rows in between the two.
 */

/** Bank tables whose rows move to the organisation. NULL on `skill_bank_skills` marks a global skill. */
export const BANK_TABLES = [
  'skill_bank_skills',
  'school_skill_bank_families',
  'school_activity_categories',
  'school_activities',
  'school_age_groups',
] as const

/** Sets `organisation_id` from the owning school on every school-owned row that has none yet. */
export async function backfillBankOrganisations(db: QueryClientContract) {
  for (const table of BANK_TABLES) {
    await db.rawQuery(
      `UPDATE \`${table}\` SET organisation_id = (SELECT organisation_id FROM schools WHERE schools.id = \`${table}\`.school_id) WHERE school_id IS NOT NULL AND organisation_id IS NULL`
    )
  }
}

/**
 * Rebuilds `organisation_bank_packs` from `school_bank_packs`. Nothing but the
 * migrations writes `organisation_bank_packs` until `school_bank_packs` is
 * dropped, so the school rows are the source of truth and a full rebuild is safe.
 */
export async function syncOrganisationBankPacks(db: QueryClientContract) {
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
      lastSyncedVersion: row.last_synced_version === null ? null : String(row.last_synced_version),
    }))
  )

  await db.from('organisation_bank_packs').delete()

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

/**
 * Merges duplicate bank rows inside each organisation (see
 * app/services/bank_merge_planner.ts for the rules), repoints every reference
 * to the survivors and rebuilds `organisation_bank_packs`.
 *
 * Idempotent: on already-merged data every plan is empty and nothing changes.
 * The second migration runs it again after backfilling, because the old
 * release keeps re-seeding default rows for a school whose rows were merged
 * away (its families, age groups and categories now sit under another
 * school), and those rows would otherwise break the organisation unique
 * indexes.
 *
 * Runs with foreign keys on (first migration) or off (second migration), so it
 * never relies on ON DELETE actions: every reference is repointed before the
 * merged-away rows are deleted.
 */
export async function mergeBankDuplicates(db: QueryClientContract) {
  /**
   * `school_activity_tag_links` only exists on databases that ran the
   * activity tags migrations. Keep its links when activities merge.
   */
  const hasTagLinks = await db.schema.hasTable('school_activity_tag_links')

  await mergeFamilies(db)
  const ageGroupPlan = await planAgeGroups(db)
  await mergeCategories(db)
  await mergeSkills(db)
  await moveTagsToGlobalOverrides(db)
  await mergeActivities(db, hasTagLinks)
  await mergeAgeGroups(db, ageGroupPlan)
  await syncOrganisationBankPacks(db)
}

async function mergeFamilies(db: QueryClientContract) {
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

  await deleteMergedAway(db, 'school_skill_bank_families', plan)
}

async function planAgeGroups(db: QueryClientContract) {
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

async function mergeAgeGroups(db: QueryClientContract, plan: MergePlan) {
  await repoint(db, 'school_activity_age_groups', 'school_age_group_id', plan, {
    pairColumn: 'school_activity_id',
  })
  await deleteMergedAway(db, 'school_age_groups', plan)
}

async function mergeCategories(db: QueryClientContract) {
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

  await repoint(db, 'school_activities', 'school_activity_category_id', plan)
  await deleteMergedAway(db, 'school_activity_categories', plan)
}

async function mergeSkills(db: QueryClientContract) {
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

  const plan = planSkillMerge(rows.map(toIdentityRow))

  await repoint(db, 'class_skills', 'skill_bank_skill_id', plan, {
    pairColumn: 'swimming_class_id',
  })
  await repoint(db, 'school_activity_skill_bank_skills', 'skill_bank_skill_id', plan, {
    pairColumn: 'school_activity_id',
  })
  await deleteMergedAway(db, 'skill_bank_skills', plan)
}

/**
 * A school that edited or removed global skill G owned an override row
 * (`source_type` 'global', `source_key` 'global:<G>'). After the merge that
 * override hides G for the whole organisation, so activity tags of the
 * organisation that still point at G move to the override, as editing a
 * global skill does at runtime (`moveActivitySkillTags` in
 * skill_bank_skills_controller.ts). Class skills are left alone, as at runtime.
 */
async function moveTagsToGlobalOverrides(db: QueryClientContract) {
  const overrides = await db
    .from('skill_bank_skills')
    .whereNotNull('organisation_id')
    .where('source_type', 'global')
    .where('source_key', 'like', 'global:%')
    .select('id', 'organisation_id', 'source_key')

  for (const override of overrides) {
    const globalSkillId = Number(String(override.source_key).slice('global:'.length))
    if (!Number.isInteger(globalSkillId) || globalSkillId <= 0) continue

    const globalSkill = await db
      .from('skill_bank_skills')
      .where('id', globalSkillId)
      .whereNull('organisation_id')
      .first()
    if (!globalSkill) continue

    const organisationActivities = db
      .from('school_activities')
      .where('organisation_id', override.organisation_id)
      .select('id')

    await db
      .from('school_activity_skill_bank_skills')
      .where('skill_bank_skill_id', globalSkillId)
      .whereIn('school_activity_id', organisationActivities)
      .whereIn(
        'school_activity_id',
        db
          .from('school_activity_skill_bank_skills')
          .where('skill_bank_skill_id', override.id)
          .select('school_activity_id')
      )
      .delete()

    await db
      .from('school_activity_skill_bank_skills')
      .where('skill_bank_skill_id', globalSkillId)
      .whereIn('school_activity_id', organisationActivities)
      .update({ skill_bank_skill_id: override.id })
  }
}

async function mergeActivities(db: QueryClientContract, hasTagLinks: boolean) {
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

  const plan = planActivityMerge(rows.map(toIdentityRow))

  await repoint(db, 'lesson_activities', 'school_activity_id', plan)
  await repoint(db, 'school_activity_age_groups', 'school_activity_id', plan, {
    pairColumn: 'school_age_group_id',
  })
  await repoint(db, 'school_activity_skill_bank_skills', 'school_activity_id', plan, {
    pairColumn: 'skill_bank_skill_id',
  })
  if (hasTagLinks) {
    await repoint(db, 'school_activity_tag_links', 'school_activity_id', plan, {
      pairColumn: 'school_activity_tag_id',
    })
  }
  await deleteMergedAway(db, 'school_activities', plan)
}

function toIdentityRow(row: Record<string, any>): MergeRow {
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
 * Points `column` at each survivor. With `pairColumn`, link rows that would
 * duplicate an existing (pair, survivor) row are deleted first.
 */
async function repoint(
  db: QueryClientContract,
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

async function deleteMergedAway(db: QueryClientContract, table: string, plan: MergePlan) {
  const mergedIds = [...plan.survivorOf.keys()]
  if (mergedIds.length > 0) {
    await db.from(table).whereIn('id', mergedIds).delete()
  }
  if (plan.reactivate.length > 0) {
    await db.from(table).whereIn('id', plan.reactivate).update({ is_active: true })
  }
}

const CONSISTENCY_CHECKS: Record<string, string> = {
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

/**
 * Throws when any bank row lacks its organisation, any reference points at a
 * missing bank row, or any row would break the organisation unique indexes.
 * Needs `school_id` to still exist on `skill_bank_skills`.
 */
export async function assertBankConsistency(db: QueryClientContract) {
  const checks = { ...CONSISTENCY_CHECKS }

  if (await db.schema.hasTable('school_activity_tag_links')) {
    checks['school_activity_tag_links pointing at a missing activity'] =
      'SELECT count(*) AS total FROM school_activity_tag_links t LEFT JOIN school_activities a ON a.id = t.school_activity_id WHERE a.id IS NULL'
  }

  const failures: string[] = []
  for (const [label, sql] of Object.entries(checks)) {
    const result = await db.rawQuery(sql)
    const total = Number(result[0]?.total ?? Number.NaN)
    if (total !== 0) {
      failures.push(`${label}: ${total}`)
    }
  }

  if (failures.length > 0) {
    throw new Error(`Bank tables are inconsistent:\n${failures.join('\n')}`)
  }
}
