import { test } from '@japa/runner'
import {
  planActivityMerge,
  planCategoryMerge,
  planKeyedMerge,
  planPackEnablement,
  planSkillMerge,
  type MergeRow,
} from '#services/bank_merge_planner'
import { compareVersions } from '#values/bank_pack'

function entries(map: Map<number, number>) {
  return Object.fromEntries(map)
}

test.group('Bank merge planner', () => {
  test('merges custom skills by normalised name', ({ assert }) => {
    const plan = planSkillMerge([
      { id: 1, organisationId: 1, name: 'Front Float ', sourceType: 'school' },
      { id: 2, organisationId: 1, name: 'front float', sourceType: 'school' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 2: 1 })
  })

  test('never merges across organisations', ({ assert }) => {
    const plan = planSkillMerge([
      { id: 1, organisationId: 1, name: 'Front Float ', sourceType: 'school' },
      { id: 2, organisationId: 2, name: 'front float', sourceType: 'school' },
    ])
    assert.equal(plan.survivorOf.size, 0)
  })

  test('merges by source key even when names differ', ({ assert }) => {
    const plan = planSkillMerge([
      { id: 3, organisationId: 1, sourceKey: 'pack:core:float', name: 'Float' },
      { id: 4, organisationId: 1, sourceKey: 'pack:core:float', name: 'Front float' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 4: 3 })
  })

  test('is transitive', ({ assert }) => {
    const plan = planActivityMerge([
      { id: 5, organisationId: 1, sourceKey: 'k1', name: 'X' },
      { id: 6, organisationId: 1, sourceKey: 'k2', name: 'X' },
      { id: 7, organisationId: 1, sourceKey: 'k2', name: 'Y' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 6: 5, 7: 5 })
  })

  test('prefers pack over legacy over custom', ({ assert }) => {
    const plan = planSkillMerge([
      { id: 10, organisationId: 1, name: 'Glide', sourceType: 'school' },
      { id: 11, organisationId: 1, name: 'Glide', sourceType: 'legacy' },
      { id: 12, organisationId: 1, name: 'Glide', sourceType: 'pack' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 10: 12, 11: 12 })
  })

  test('keeps the locally edited pack row', ({ assert }) => {
    const plan = planSkillMerge([
      { id: 20, organisationId: 1, sourceKey: 'k', sourceType: 'pack', sourceVersion: '0.2' },
      { id: 21, organisationId: 1, sourceKey: 'k', sourceType: 'pack', sourceVersion: null },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 20: 21 })
  })

  test('keeps the highest synced pack version', ({ assert }) => {
    const plan = planSkillMerge([
      { id: 22, organisationId: 1, sourceKey: 'k', sourceType: 'pack', sourceVersion: '0.1' },
      { id: 23, organisationId: 1, sourceKey: 'k', sourceType: 'pack', sourceVersion: '0.10' },
      { id: 24, organisationId: 1, sourceKey: 'k', sourceType: 'pack', sourceVersion: '0.2' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 22: 23, 24: 23 })
  })

  test('reactivates a survivor when a merged row was active', ({ assert }) => {
    const rows: MergeRow[] = [
      { id: 30, organisationId: 1, name: 'Kick', sourceType: 'pack', isActive: false },
      { id: 31, organisationId: 1, name: 'Kick', sourceType: 'school', isActive: true },
    ]
    const plan = planSkillMerge(rows)
    assert.deepEqual(entries(plan.survivorOf), { 31: 30 })
    assert.deepEqual(plan.reactivate, [30])
  })

  test('prefers an active row over a removed one of the same rank', ({ assert }) => {
    const rows: MergeRow[] = [
      { id: 32, organisationId: 1, name: 'Kick', sourceType: 'school', isActive: false },
      { id: 33, organisationId: 1, name: 'Kick', sourceType: 'school', isActive: true },
    ]
    const plan = planSkillMerge(rows)
    assert.deepEqual(entries(plan.survivorOf), { 32: 33 })
    assert.deepEqual(plan.reactivate, [])
  })

  test('a removed pack row loses to an active synced one', ({ assert }) => {
    const plan = planSkillMerge([
      {
        id: 25,
        organisationId: 1,
        sourceKey: 'k',
        sourceType: 'pack',
        sourceVersion: null,
        isActive: false,
      },
      {
        id: 26,
        organisationId: 1,
        sourceKey: 'k',
        sourceType: 'pack',
        sourceVersion: '0.2',
        isActive: true,
      },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 25: 26 })
    assert.deepEqual(plan.reactivate, [])
  })

  test('a removed pack activity loses to an active synced one', ({ assert }) => {
    const plan = planActivityMerge([
      {
        id: 27,
        organisationId: 1,
        name: 'Tread and talk edited',
        sourceKey: 'k',
        sourceType: 'pack',
        sourceVersion: null,
        isActive: false,
      },
      {
        id: 28,
        organisationId: 1,
        name: 'Tread and talk',
        sourceKey: 'k',
        sourceType: 'pack',
        sourceVersion: '0.1',
        isActive: true,
      },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 27: 28 })
  })

  test('merges families and age groups by key, lowest id wins', ({ assert }) => {
    const plan = planKeyedMerge([
      { id: 41, organisationId: 1, key: 'propulsion' },
      { id: 40, organisationId: 1, key: 'propulsion' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 41: 40 })
  })

  test('merges categories by normalised name', ({ assert }) => {
    const plan = planCategoryMerge([
      { id: 52, organisationId: 1, name: 'Drills' },
      { id: 50, organisationId: 1, name: ' drills ' },
    ])
    assert.deepEqual(entries(plan.survivorOf), { 52: 50 })
  })

  test('pack enablement is enabled if any school enabled it', ({ assert }) => {
    const rows = planPackEnablement([
      {
        organisationId: 1,
        bankPackId: 1,
        isEnabled: false,
        enabledVersion: '0.1',
        lastSyncedVersion: '0.1',
      },
      {
        organisationId: 1,
        bankPackId: 1,
        isEnabled: true,
        enabledVersion: '0.2',
        lastSyncedVersion: null,
      },
    ])
    assert.deepEqual(rows, [
      {
        organisationId: 1,
        bankPackId: 1,
        isEnabled: true,
        enabledVersion: '0.2',
        lastSyncedVersion: '0.1',
      },
    ])
  })

  test('compareVersions orders numerically', ({ assert }) => {
    assert.equal(compareVersions('0.10', '0.2'), 1)
    assert.equal(compareVersions(null, '0.1'), -1)
    assert.equal(compareVersions('1.0', '1'), 0)
  })
})
