import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import type Program from '#models/program'
import SchoolLevelSetting from '#models/school_level_setting'
import Plan from '#models/plan'
import SchoolPlanSetting from '#models/school_plan_setting'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import PlanBackfillService from '#services/plan_backfill_service'

async function seedOrgAndSchool() {
  const organisation = await OrganisationFactory.create()
  const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
  return { organisation, school }
}

async function seedLevel(program: Program, overrides: Record<string, unknown> = {}) {
  return program.related('levels').create({
    code: 'P01L01',
    name: 'Aquatic therapy',
    ageGroup: '4-7',
    description: 'Level description',
    defaultFee: 6_000,
    capacity: 10,
    classesCount: 10,
    audience: 'child',
    ...overrides,
  })
}

test.group('PlanCatalogLookup.resolve', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("resolves a plan's own public id", async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Bronze plan',
      description: null,
      lessonsPerCycle: 8,
      defaultFee: 7_000,
      position: 1,
      isActive: true,
    })
    await SchoolPlanSetting.create({
      schoolId: school.id,
      planId: plan.id,
      fee: 7_500,
      available: true,
    })

    const resolved = await new PlanCatalogLookup().resolve(school, [plan.publicId])

    const entry = resolved.get(plan.publicId)
    assert.exists(entry)
    assert.equal(entry!.plan!.id, plan.id)
    assert.equal(entry!.level.id, level.id)
    assert.equal(entry!.fee, 7_500)
    assert.equal(entry!.lessonsPerCycle, 8)
  })

  test("resolves a plan's legacy level public id to the same entry", async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: level.name,
      description: level.description,
      lessonsPerCycle: level.classesCount ?? 0,
      defaultFee: level.defaultFee,
      position: 1,
      isActive: true,
      legacyLevelPublicId: level.publicId,
    })

    const resolved = await new PlanCatalogLookup().resolve(school, [level.publicId!])

    const entry = resolved.get(level.publicId!)
    assert.exists(entry)
    assert.equal(entry!.plan!.id, plan.id)

    // Resolving the plan's own public id at the same time lands on an
    // equivalent entry for the same plan/level pair.
    const resolvedBoth = await new PlanCatalogLookup().resolve(school, [
      level.publicId!,
      plan.publicId,
    ])
    assert.equal(resolvedBoth.get(level.publicId!)!.plan!.id, plan.id)
    assert.equal(resolvedBoth.get(plan.publicId)!.plan!.id, plan.id)
  })

  test('a level with no active plan is not sellable: its public id does not resolve', async ({
    assert,
  }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    await SchoolLevelSetting.create({ schoolId: school.id, levelId: level.id, fee: 6_750 })

    const resolved = await new PlanCatalogLookup().resolve(school, [level.publicId!])

    assert.equal(resolved.size, 0)
  })

  test('a level whose only plan is inactive is not sellable', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program, { defaultFee: 5_250 })
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Retired plan',
      description: null,
      lessonsPerCycle: 8,
      defaultFee: 7_000,
      position: 1,
      isActive: false,
      legacyLevelPublicId: level.publicId,
    })

    const resolved = await new PlanCatalogLookup().resolve(school, [
      level.publicId!,
      plan.publicId,
    ])

    assert.equal(resolved.size, 0)
    assert.deepEqual(await new PlanCatalogLookup().sellableEntries(school), [])
  })

  test('an unmatched id is omitted from the result, not thrown', async ({ assert }) => {
    const { school } = await seedOrgAndSchool()

    const resolved = await new PlanCatalogLookup().resolve(school, ['does-not-exist'])

    assert.equal(resolved.size, 0)
    assert.isUndefined(resolved.get('does-not-exist'))
  })

  test('results are keyed by the requested input id', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const levelA = await seedLevel(program, { code: 'P01L01' })
    const levelB = await seedLevel(program, { code: 'P01L02', name: 'Level B' })
    await new PlanBackfillService().backfill()

    const resolved = await new PlanCatalogLookup().resolve(school, [
      levelA.publicId!,
      'unknown-id',
      levelB.publicId!,
    ])

    assert.deepEqual([...resolved.keys()].sort(), [levelA.publicId!, levelB.publicId!].sort())
    assert.equal(resolved.get(levelA.publicId!)!.level.id, levelA.id)
    assert.equal(resolved.get(levelB.publicId!)!.level.id, levelB.id)
  })

  test('an unavailable plan does not resolve', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Unavailable plan',
      description: null,
      lessonsPerCycle: 8,
      defaultFee: 7_000,
      position: 1,
      isActive: true,
    })
    await SchoolPlanSetting.create({
      schoolId: school.id,
      planId: plan.id,
      fee: null,
      available: false,
    })

    const resolved = await new PlanCatalogLookup().resolve(school, [plan.publicId])

    assert.equal(resolved.size, 0)
  })
})
