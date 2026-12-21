import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import PlanAuthoringException from '#exceptions/plan_authoring_exception'
import ProgramAuthoringException from '#exceptions/program_authoring_exception'
import Level from '#models/level'
import Plan from '#models/plan'
import Program from '#models/program'
import type School from '#models/school'
import SchoolPlanSetting from '#models/school_plan_setting'
import CustomerPurchaseService from '#services/customer_purchase_service'
import PaystackClient from '#services/paystack_client'
import PlanAuthoringService from '#services/plan_authoring_service'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import ProgramAuthoringService from '#services/program_authoring_service'
import { putLevelsOnSale, seedSwimYear } from '#tests/helpers'

async function programWithLevels(names: string[]) {
  const organisation = await OrganisationFactory.create()
  const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
  const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
  const levels: Level[] = []
  for (const name of names) {
    levels.push(await LevelFactory.merge({ programId: program.id, name }).create())
  }
  await putLevelsOnSale(organisation.id)
  return { organisation, school, program, levels }
}

/** Buy a plan through the real registration flow (creates enrollment_plans + purchase_items). */
async function buy(school: School, plan: Plan) {
  await seedSwimYear(school)
  await new CustomerPurchaseService(
    new PaystackClient(),
    new PlanCatalogLookup()
  ).captureRegistration(school, {
    contactName: 'Ama Mensah',
    contactEmail: 'ama@example.com',
    contactPhone: '0555000111',
    whatsapp: '0555000111',
    learners: [
      {
        planPublicId: plan.publicId,
        firstName: 'Kofi',
        lastName: 'Mensah',
        dateOfBirth: DateTime.fromISO('2018-01-01'),
        gender: 'Male',
        nationality: 'Ghanaian',
        residentialLocation: 'Accra',
        medicalInfo: 'None',
        swimmingExperience: 'Beginner',
      },
    ],
  } as any)
}

function levelInput(level: Level) {
  return {
    id: level.id,
    name: level.name,
    ageGroup: level.ageGroup,
    description: level.description,
    classesCount: level.classesCount ?? 10,
    audience: level.audience as 'child' | 'adult',
  }
}

function planInput(plan: Plan, overrides: Record<string, unknown> = {}) {
  return {
    levelId: plan.levelId,
    name: plan.name,
    description: plan.description,
    lessonsPerCycle: plan.lessonsPerCycle,
    price: plan.defaultFee / 100,
    position: plan.position,
    schoolPrice: null,
    availableAtSchool: true,
    isActive: true,
    ...overrides,
  }
}

test.group('Program authoring with plans', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("deleting a program removes its levels' unsold plans", async ({ assert }) => {
    const { school, program, levels } = await programWithLevels(['Watersmart'])
    const plan = await Plan.findByOrFail('levelId', levels[0].id)
    await SchoolPlanSetting.create({
      schoolId: school.id,
      planId: plan.id,
      fee: null,
      available: true,
    })

    await new ProgramAuthoringService().destroy(program)

    assert.isNull(await Program.find(program.id))
    assert.isNull(await Plan.find(plan.id))
    assert.lengthOf(await SchoolPlanSetting.all(), 0)
  })

  test('removing a level whose plan was sold is refused and deletes nothing', async ({
    assert,
  }) => {
    const { school, program, levels } = await programWithLevels(['Starter', 'Watersmart'])
    const [starter, watersmart] = levels
    const plan = await Plan.findByOrFail('levelId', watersmart.id)
    await buy(school, plan)

    await assert.rejects(
      () =>
        new ProgramAuthoringService().update(program, {
          name: program.name,
          description: program.description,
          levels: [levelInput(starter)],
        }),
      "Watersmart has plans that have been sold, so it can't be removed. Remove or hide it from sale in Plans instead."
    )
    assert.isNotNull(await Level.find(watersmart.id))
    assert.isNotNull(await Plan.find(plan.id))
  })

  test('deleting a program whose plan was sold is refused', async ({ assert }) => {
    const { school, program, levels } = await programWithLevels(['Watersmart'])
    await buy(school, await Plan.findByOrFail('levelId', levels[0].id))

    try {
      await new ProgramAuthoringService().destroy(program)
      assert.fail('expected a refusal')
    } catch (error) {
      assert.instanceOf(error, ProgramAuthoringException)
    }
    assert.isNotNull(await Program.find(program.id))
    assert.isNotNull(await Level.find(levels[0].id))
  })
})

test.group('Plan authoring', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('a deactivated plan can be switched back on sale', async ({ assert }) => {
    const { school, levels } = await programWithLevels(['Watersmart'])
    const plan = await Plan.findByOrFail('levelId', levels[0].id)
    plan.isActive = false
    await plan.save()

    await new PlanAuthoringService().update(plan, planInput(plan, { isActive: true }), school.id)

    await plan.refresh()
    assert.isTrue(plan.isActive)
  })

  test("a sold plan's level cannot change", async ({ assert }) => {
    const { school, levels } = await programWithLevels(['Starter', 'Watersmart'])
    const plan = await Plan.findByOrFail('levelId', levels[1].id)
    await buy(school, plan)

    try {
      await new PlanAuthoringService().update(
        plan,
        planInput(plan, { levelId: levels[0].id, name: 'Renamed' }),
        school.id
      )
      assert.fail('expected a refusal')
    } catch (error) {
      assert.instanceOf(error, PlanAuthoringException)
    }
    const fresh = await Plan.findOrFail(plan.id)
    assert.equal(fresh.levelId, levels[1].id)
    assert.notEqual(fresh.name, 'Renamed')
  })

  test("an unsold plan's level can change", async ({ assert }) => {
    const { school, levels } = await programWithLevels(['Starter', 'Watersmart'])
    const plan = await Plan.findByOrFail('levelId', levels[1].id)

    await new PlanAuthoringService().update(
      plan,
      planInput(plan, { levelId: levels[0].id }),
      school.id
    )

    const moved = await Plan.findOrFail(plan.id)
    assert.equal(moved.levelId, levels[0].id)
  })

  test("moving an unsold plan to another level clears its legacy level id", async ({
    assert,
  }) => {
    const { school, levels } = await programWithLevels(['Starter', 'Watersmart'])
    const plan = await Plan.findByOrFail('levelId', levels[1].id)
    assert.equal(plan.legacyLevelPublicId, levels[1].publicId)

    await new PlanAuthoringService().update(
      plan,
      planInput(plan, { levelId: levels[0].id }),
      school.id
    )

    const moved = await Plan.findOrFail(plan.id)
    assert.isNull(moved.legacyLevelPublicId)
    // The old level id no longer resolves to the moved plan.
    const resolved = await new PlanCatalogLookup().resolve(school, [levels[1].publicId!])
    assert.notEqual(resolved.get(levels[1].publicId!)?.plan?.id, plan.id)
  })

  test("saving an unsold plan on the same level keeps its legacy level id", async ({
    assert,
  }) => {
    const { school, levels } = await programWithLevels(['Starter'])
    const plan = await Plan.findByOrFail('levelId', levels[0].id)

    await new PlanAuthoringService().update(
      plan,
      planInput(plan, { name: 'Renamed' }),
      school.id
    )

    const fresh = await Plan.findOrFail(plan.id)
    assert.equal(fresh.legacyLevelPublicId, levels[0].publicId)
  })
})
