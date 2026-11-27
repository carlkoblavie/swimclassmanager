import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { planPackEnablement } from '#services/bank_merge_planner'

/**
 * Shared steps of the two migrations that move banks from schools to
 * organisations (database/migrations/*_move_banks_to_organisations.ts and
 * *_drop_school_scope_from_banks.ts). Both need them while `school_id` still
 * exists: the first migration after merging, the second again before dropping
 * `school_id`, because the old release keeps writing school-scoped rows in
 * between the two.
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
