import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import type Program from '#models/program'
import SchoolLevelSetting from '#models/school_level_setting'
import Plan from '#models/plan'
import SchoolPlanSetting from '#models/school_plan_setting'
import CustomerCatalogService from '#services/customer_catalog_service'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import PlanBackfillService from '#services/plan_backfill_service'

function catalogService() {
  return new CustomerCatalogService(new PlanCatalogLookup())
}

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

test.group('Catalog lists plans, same shape', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('a level with no plan is not listed: fees live on plans only', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    await SchoolLevelSetting.create({ schoolId: school.id, levelId: level.id, fee: 6_500 })

    const result = await catalogService().plansFor(school)

    assert.isUndefined(result.programs.find((p) => p.publicId === program.publicId))
  })

  test("a level's backfilled plan is listed exactly as the level was", async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    await SchoolLevelSetting.create({ schoolId: school.id, levelId: level.id, fee: 6_500 })
    await new PlanBackfillService().seedForDeploy(organisation.id)

    const result = await catalogService().plansFor(school)

    const programCard = result.programs.find((p) => p.publicId === program.publicId)
    assert.exists(programCard)
    assert.lengthOf(programCard!.levels, 1)
    const card = programCard!.levels[0]
    assert.equal(card.publicId, level.publicId)
    assert.equal(card.name, 'Aquatic therapy')
    assert.equal(card.description, 'Level description')
    assert.equal(card.code, level.code)
    assert.equal(card.audience, 'child')
    assert.equal(card.fee.raw, 6_500)
    assert.equal(card.lessonsToComplete, 10)
    assert.lengthOf(programCard!.plans, 1)
  })

  test('a level with an active plan whose name differs is shown as "Level · Plan"', async ({
    assert,
  }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program, { name: 'Base level' })
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Bronze plan',
      description: 'Bronze plan description',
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

    const result = await catalogService().plansFor(school)

    const programCard = result.programs.find((p) => p.publicId === program.publicId)!
    assert.lengthOf(programCard.levels, 1)
    const card = programCard.levels[0]
    assert.equal(card.publicId, plan.publicId)
    // The level ("Base level") and plan ("Bronze plan") names differ, so
    // the store label prefixes the level name.
    assert.equal(card.name, 'Base level · Bronze plan')
    assert.equal(card.description, 'Bronze plan description')
    assert.equal(card.code, level.code)
    assert.equal(card.audience, level.audience)
    assert.equal(card.fee.raw, 7_500)
    assert.equal(card.lessonsToComplete, 8)

    assert.lengthOf(programCard.plans, 1)
    assert.equal(programCard.plans[0].publicId, plan.publicId)
    assert.equal(programCard.plans[0].levelPublicId, level.publicId)
    assert.equal(programCard.plans[0].name, 'Base level · Bronze plan')
    assert.equal(programCard.plans[0].fee.raw, 7_500)
    assert.equal(programCard.plans[0].lessonsPerCycle, 8)
  })

  test('a plan name that only differs from its level by surrounding spaces is treated as the same name', async ({
    assert,
  }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program, { name: 'Watersmart' })
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Watersmart ',
      description: null,
      lessonsPerCycle: 10,
      defaultFee: 6_000,
      position: 1,
      isActive: true,
    })
    await SchoolPlanSetting.create({ schoolId: school.id, planId: plan.id, available: true })

    const result = await catalogService().plansFor(school)

    const programCard = result.programs.find((p) => p.publicId === program.publicId)!
    assert.equal(programCard.levels[0].name, 'Watersmart')
    assert.equal(programCard.plans[0].name, 'Watersmart')
  })

  test('a plan with a legacy level public id is shown under that id', async ({ assert }) => {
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

    const result = await catalogService().plansFor(school)

    const programCard = result.programs.find((p) => p.publicId === program.publicId)!
    assert.equal(programCard.levels[0].publicId, level.publicId)
    assert.equal(programCard.plans[0].publicId, plan.publicId)
  })

  test('an inactive plan is not sellable', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Inactive plan',
      description: null,
      lessonsPerCycle: 8,
      defaultFee: 7_000,
      position: 1,
      isActive: false,
    })

    const result = await catalogService().plansFor(school)

    // The level has no *active* plan, so nothing of it is on sale.
    assert.isUndefined(result.programs.find((p) => p.publicId === program.publicId))
  })

  test('an unavailable plan is omitted while an available sibling plan is kept', async ({
    assert,
  }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    const availablePlan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Available plan',
      description: null,
      lessonsPerCycle: 8,
      defaultFee: 7_000,
      position: 1,
      isActive: true,
    })
    const unavailablePlan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Unavailable plan',
      description: null,
      lessonsPerCycle: 12,
      defaultFee: 9_000,
      position: 2,
      isActive: true,
    })
    await SchoolPlanSetting.create({
      schoolId: school.id,
      planId: unavailablePlan.id,
      fee: null,
      available: false,
    })

    const result = await catalogService().plansFor(school)

    const programCard = result.programs.find((p) => p.publicId === program.publicId)!
    assert.lengthOf(programCard.levels, 1)
    assert.equal(programCard.levels[0].publicId, availablePlan.publicId)
    assert.lengthOf(programCard.plans, 1)
    assert.equal(programCard.plans[0].publicId, availablePlan.publicId)
    const unavailableIds = [
      ...programCard.levels.map((l) => l.publicId),
      ...programCard.plans.map((p) => p.publicId),
    ]
    assert.notInclude(unavailableIds, unavailablePlan.publicId)
  })

  test('a level hidden for the school hides its plans too', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    await SchoolLevelSetting.create({ schoolId: school.id, levelId: level.id, available: false })
    await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Plan on a hidden level',
      description: null,
      lessonsPerCycle: 8,
      defaultFee: 7_000,
      position: 1,
      isActive: true,
    })

    const result = await catalogService().plansFor(school)

    const programCard = result.programs.find((p) => p.publicId === program.publicId)
    assert.isUndefined(programCard)
  })

  test('the deploy seeding puts a plan-less level back on sale under its old public id', async ({
    assert,
  }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program, { name: 'Review Focus 2' })
    await SchoolLevelSetting.create({
      schoolId: school.id,
      levelId: level.id,
      fee: 6_500,
      available: true,
    })

    const service = catalogService()
    const before = await service.plansFor(school)

    await new PlanBackfillService().seedForDeploy(organisation.id)

    const after = await service.plansFor(school)

    assert.lengthOf(before.programs, 0)
    const afterLevels = after.programs.map((p) => p.levels)
    assert.lengthOf(afterLevels, 1)
    assert.equal(afterLevels[0][0].publicId, level.publicId)
    assert.equal(afterLevels[0][0].name, 'Review Focus 2')
    assert.equal(afterLevels[0][0].fee.raw, 6_500)
  })

  test('rerunning the plan backfill leaves a plan-less level off sale', async ({ assert }) => {
    const { organisation, school } = await seedOrgAndSchool()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program, { name: 'Review Focus 2' })
    await SchoolLevelSetting.create({
      schoolId: school.id,
      levelId: level.id,
      fee: 6_500,
      available: true,
    })

    // The default rerun creates no plans; even --create-plans creates them inactive.
    await new PlanBackfillService().backfill({ organisationId: organisation.id })
    await new PlanBackfillService().backfill({
      organisationId: organisation.id,
      createPlans: true,
    })

    const after = await catalogService().plansFor(school)

    assert.lengthOf(after.programs, 0)
  })
})
