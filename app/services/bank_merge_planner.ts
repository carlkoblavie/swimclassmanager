import { compareVersions } from '#values/bank_pack'

export type MergeRow = {
  id: number
  organisationId: number
  name?: string
  sourceKey?: string | null
  sourceType?: string
  sourceVersion?: string | null
  key?: string
  isActive?: boolean
}

export type MergePlan = {
  /** Every merged-away id maps to its survivor id. Survivors are never keys. */
  survivorOf: Map<number, number>
  /** Survivor ids that must be set active because a merged-away row was active. */
  reactivate: number[]
}

export type PackEnablementRow = {
  organisationId: number
  bankPackId: number
  isEnabled: boolean
  enabledVersion: string
  lastSyncedVersion: string | null
}

const SOURCE_RANK: Record<string, number> = { pack: 0, global: 1, legacy: 2, school: 3 }

function normalise(name: string | undefined) {
  return (name ?? '').trim().toLowerCase()
}

function sourceRank(row: MergeRow) {
  return SOURCE_RANK[row.sourceType ?? 'school'] ?? SOURCE_RANK.school
}

/**
 * Negative when `a` should survive over `b`. Order: `source_type` rank, then
 * active over removed, then (pack rows) locally edited over synced and the
 * highest synced version, then lowest id. Active comes before "edited"
 * because removing a pack row also clears its `source_version`, so a removed
 * row would otherwise look edited, win, and stop receiving pack updates.
 */
function compareSurvivor(a: MergeRow, b: MergeRow) {
  const rank = sourceRank(a) - sourceRank(b)
  if (rank !== 0) return rank

  const aActive = a.isActive !== false
  const bActive = b.isActive !== false
  if (aActive !== bActive) return aActive ? -1 : 1

  if (a.sourceType === 'pack' && b.sourceType === 'pack') {
    const aLocal = (a.sourceVersion ?? null) === null
    const bLocal = (b.sourceVersion ?? null) === null
    if (aLocal !== bLocal) return aLocal ? -1 : 1
    const version = compareVersions(b.sourceVersion ?? null, a.sourceVersion ?? null)
    if (version !== 0) return version
  }

  return a.id - b.id
}

function buildPlan(groups: MergeRow[][], compare: (a: MergeRow, b: MergeRow) => number): MergePlan {
  const survivorOf = new Map<number, number>()
  const reactivate: number[] = []

  for (const group of groups) {
    if (group.length < 2) continue

    const sorted = [...group].sort(compare)
    const survivor = sorted[0]
    const mergedAway = sorted.slice(1)

    for (const row of mergedAway) {
      survivorOf.set(row.id, survivor.id)
    }

    if (survivor.isActive === false && mergedAway.some((row) => row.isActive === true)) {
      reactivate.push(survivor.id)
    }
  }

  return { survivorOf, reactivate }
}

function groupBy(rows: MergeRow[], keyOf: (row: MergeRow) => string | null) {
  const groups = new Map<string, MergeRow[]>()

  for (const row of rows) {
    const key = keyOf(row)
    if (key === null) continue
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }

  return [...groups.values()]
}

function planIdentityMerge(rows: MergeRow[]): MergePlan {
  const parent = new Map<number, number>()
  const find = (id: number): number => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root)!
    parent.set(id, root)
    return root
  }
  const union = (a: number, b: number) => {
    const rootA = find(a)
    const rootB = find(b)
    if (rootA !== rootB) parent.set(rootB, rootA)
  }

  for (const row of rows) parent.set(row.id, row.id)

  const seen = new Map<string, number>()
  const link = (token: string, id: number) => {
    const existing = seen.get(token)
    if (existing === undefined) seen.set(token, id)
    else union(existing, id)
  }

  for (const row of rows) {
    if (row.sourceKey) link(`${row.organisationId}|key|${row.sourceKey}`, row.id)
    const name = normalise(row.name)
    if (name) link(`${row.organisationId}|name|${name}`, row.id)
  }

  const byRoot = new Map<number, MergeRow[]>()
  for (const row of rows) {
    const root = find(row.id)
    const group = byRoot.get(root) ?? []
    group.push(row)
    byRoot.set(root, group)
  }

  return buildPlan([...byRoot.values()], compareSurvivor)
}

export function planSkillMerge(rows: MergeRow[]): MergePlan {
  return planIdentityMerge(rows)
}

export function planActivityMerge(rows: MergeRow[]): MergePlan {
  return planIdentityMerge(rows)
}

/** Families and age groups: same `key` within an organisation, lowest id wins. */
export function planKeyedMerge(rows: MergeRow[]): MergePlan {
  const groups = groupBy(rows, (row) => (row.key ? `${row.organisationId}|${row.key}` : null))
  return buildPlan(groups, (a, b) => a.id - b.id)
}

/** Categories: same normalised name within an organisation, lowest id wins. */
export function planCategoryMerge(rows: MergeRow[]): MergePlan {
  const groups = groupBy(rows, (row) => {
    const name = normalise(row.name)
    return name ? `${row.organisationId}|${name}` : null
  })
  return buildPlan(groups, (a, b) => a.id - b.id)
}

function highestVersion(a: string | null, b: string | null) {
  return compareVersions(a, b) >= 0 ? a : b
}

export function planPackEnablement(rows: PackEnablementRow[]): PackEnablementRow[] {
  const merged = new Map<string, PackEnablementRow>()

  for (const row of rows) {
    const key = `${row.organisationId}|${row.bankPackId}`
    const existing = merged.get(key)

    if (!existing) {
      merged.set(key, { ...row })
      continue
    }

    existing.isEnabled = existing.isEnabled || row.isEnabled
    existing.enabledVersion = highestVersion(existing.enabledVersion, row.enabledVersion)!
    existing.lastSyncedVersion = highestVersion(existing.lastSyncedVersion, row.lastSyncedVersion)
  }

  return [...merged.values()]
}
