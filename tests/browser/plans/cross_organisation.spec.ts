import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { joinSchool, seedRoles, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'
import Plan from '#models/plan'
import type User from '#models/user'
import { planValidator } from '#validators/plan'

/** An administrator of a school in its own organisation, with one level and a plan on it. */
async function adminWithPlan(levelName: string) {
  const admin: User = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
  await joinSchool(admin, school, RoleName.ADMINISTRATOR)
  const program = await ProgramFactory.merge({
    name: 'Learn to Swim',
    organisationId: school.organisationId,
  }).create()
  const level = await LevelFactory.merge({ programId: program.id, name: levelName }).create()
  const plan = await Plan.create({
    organisationId: school.organisationId,
    levelId: level.id,
    name: `${levelName} · Full`,
    description: null,
    lessonsPerCycle: 20,
    defaultFee: 340_000,
    position: 1,
    isActive: true,
  })
  return { admin, school, level, plan }
}

function planBody(levelId: number, name: string) {
  return {
    levelId,
    name,
    description: null,
    lessonsPerCycle: 10,
    price: 100,
    position: 1,
    schoolPrice: null,
    availableAtSchool: true,
    isActive: true,
  }
}

test.group('Plans across organisations', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test("another organisation's admin cannot open, change or delete a plan", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { plan, level } = await adminWithPlan('Watersmart')
    const { admin: outsider, level: outsiderLevel } = await adminWithPlan('Starter')
    await browserContext.loginAs(outsider)

    const page = await visit(route('home'))
    const response = await page.goto(route('plans.edit', { id: plan.id }))
    assert.equal(response?.status(), 404)

    await page.goto(route('home'))
    const url = urlFor('plans.update', { id: plan.id })
    assert.equal(
      await sendPageRequest(page, 'PUT', url, planBody(outsiderLevel.id, 'Hijacked')),
      404
    )
    assert.equal(await sendPageRequest(page, 'DELETE', url), 404)

    await plan.refresh()
    assert.equal(plan.name, 'Watersmart · Full')
    assert.equal(plan.levelId, level.id)
    assert.isTrue(plan.isActive)
  })

  test("an admin cannot create or move a plan onto another organisation's level", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { level: foreignLevel } = await adminWithPlan('Watersmart')
    const { admin, school, plan, level } = await adminWithPlan('Starter')
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.index'))
    await sendPageRequest(
      page,
      'POST',
      urlFor('plans.store'),
      planBody(foreignLevel.id, 'Smuggled')
    )
    await sendPageRequest(
      page,
      'PUT',
      urlFor('plans.update', { id: plan.id }),
      planBody(foreignLevel.id, 'Moved')
    )

    // The same request on the admin's own level goes through, so the refusals
    // above are not down to the request itself.
    await sendPageRequest(page, 'POST', urlFor('plans.store'), planBody(level.id, 'Own'))
    assert.exists(await Plan.findBy('name', 'Own'))

    assert.isNull(await Plan.findBy('name', 'Smuggled'))
    await plan.refresh()
    assert.equal(plan.levelId, level.id)
    assert.equal(plan.name, 'Starter · Full')
    const plansOnForeignLevel = await Plan.query().where('levelId', foreignLevel.id)
    assert.lengthOf(plansOnForeignLevel, 1)

    // The refusal is a validation error on the level field.
    const [error] = await planValidator
      .validate(planBody(foreignLevel.id, 'Smuggled'), {
        meta: { organisationId: school.organisationId },
      })
      .then(() => [null])
      .catch((failed) => [failed])
    assert.exists(error)
    assert.equal(error.messages[0].field, 'levelId')
  })
})
