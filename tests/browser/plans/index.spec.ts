import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { joinSchool, seedRoles, seedSwimYear } from '#tests/helpers'
import { RoleName } from '#values/role'
import Plan from '#models/plan'
import School from '#models/school'
import type User from '#models/user'
import CustomerCatalogService from '#services/customer_catalog_service'
import CustomerPurchaseService from '#services/customer_purchase_service'
import PaystackClient from '#services/paystack_client'
import PlanCatalogLookup from '#services/plan_catalog_lookup'

/** An administrator of a school whose organisation runs "Learn to Swim · Watersmart". */
async function adminWithWatersmart() {
  const admin: User = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
  await joinSchool(admin, school, RoleName.ADMINISTRATOR)
  const program = await ProgramFactory.merge({
    name: 'Learn to Swim',
    organisationId: school.organisationId,
  }).create()
  const level = await LevelFactory.merge({
    programId: program.id,
    name: 'Watersmart',
    defaultFee: 0,
  }).create()
  return { admin, school, program, level }
}

/** The public catalogue's plans, as swimafricaghana.com reads them. */
async function cataloguePlans(school: School) {
  const catalogue = await new CustomerCatalogService(new PlanCatalogLookup()).plansFor(
    await School.findOrFail(school.id)
  )
  return catalogue.programs.flatMap((program) => program.plans)
}

/**
 * A plan named plainly, as the admin now types it ("Half") — the catalogue
 * prefixes the level name itself ("Watersmart · Half") when the two differ.
 */
async function watersmartHalf(organisationId: number, levelId: number) {
  return Plan.create({
    organisationId,
    levelId,
    name: 'Half',
    description: null,
    lessonsPerCycle: 20,
    defaultFee: 340_000,
    position: 1,
    isActive: true,
  })
}

test.group('Plans menu', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('an admin adds a plan for a cohort level and it goes on the website', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, school } = await adminWithWatersmart()
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.index'))
    // Watersmart has no plan yet, so nothing of it is sold.
    await page.assertVisible(page.getByText('Not on the website'))
    await page.getByRole('link', { name: 'Add plan' }).click()

    await page.getByLabel('Plan name').fill('Half')
    await page.getByLabel('Cohort level').selectOption({ label: 'Learn to Swim · Watersmart' })
    await page.getByLabel('Lessons per cycle').fill('20')
    await page.getByLabel('Price (GHS)').fill('3400')
    await page.getByRole('button', { name: 'Save plan' }).click()

    await page.assertPath(route('plans.index'))
    // Plans are grouped under a level sub-heading, so a short plan name
    // ("Half") still reads unambiguously.
    await page.assertVisible(page.getByRole('heading', { name: 'Watersmart', exact: true }))
    const row = page.getByRole('row', { name: /Half/ })
    await page.assertVisible(row)
    await page.assertVisible(row.getByText('20 lessons'))
    await page.assertVisible(row.getByText('GHS 3,400.00'))
    await page.assertVisible(row.getByText('On website'))
    // The index table has no cohort level column (the form still sets it).
    await page.assertNotExists(page.getByRole('columnheader', { name: 'Cohort level' }))
    await page.assertNotExists(page.getByText('Not on the website'))

    const plans = await cataloguePlans(school)
    assert.lengthOf(plans, 1)
    // The catalogue prefixes the level name since the plan is named "Half" only.
    assert.equal(plans[0].name, 'Watersmart · Half')
    assert.equal(plans[0].lessonsPerCycle, 20)
    assert.equal(plans[0].fee.raw, 340_000)
  })

  test('plans are grouped under a level sub-heading, disambiguating same-named plans', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { admin, school, program, level } = await adminWithWatersmart()
    const elementary = await LevelFactory.merge({
      programId: program.id,
      name: 'Elementary',
      defaultFee: 0,
    }).create()
    await watersmartHalf(school.organisationId, level.id)
    await Plan.create({
      organisationId: school.organisationId,
      levelId: elementary.id,
      name: 'Half',
      description: null,
      lessonsPerCycle: 20,
      defaultFee: 400_000,
      position: 1,
      isActive: true,
    })
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.index'))

    await page.assertVisible(page.getByRole('heading', { name: 'Watersmart', exact: true }))
    await page.assertVisible(page.getByRole('heading', { name: 'Elementary', exact: true }))

    const watersmartGroup = page.getByTestId('level-plan-group').filter({ hasText: 'Watersmart' })
    const elementaryGroup = page.getByTestId('level-plan-group').filter({ hasText: 'Elementary' })
    await page.assertVisible(watersmartGroup.getByText('GHS 3,400.00'))
    await page.assertVisible(elementaryGroup.getByText('GHS 4,000.00'))
  })

  test('editing the price changes the catalogue price', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, school, level } = await adminWithWatersmart()
    const plan = await watersmartHalf(school.organisationId, level.id)
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.edit', { id: plan.id }))
    await page.getByLabel('Price (GHS)').fill('3600')
    await page.getByRole('button', { name: 'Save plan' }).click()

    await page.assertPath(route('plans.index'))
    await page.assertVisible(page.getByText('GHS 3,600.00'))
    const plans = await cataloguePlans(school)
    assert.equal(plans[0].fee.raw, 360_000)
  })

  test("a school price overrides the plan's price at this school only", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, school, level } = await adminWithWatersmart()
    const plan = await watersmartHalf(school.organisationId, level.id)
    const otherSchool = await SchoolFactory.merge({
      organisationId: school.organisationId,
    }).create()
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.edit', { id: plan.id }))
    await page.getByLabel('Price at this school (GHS)').fill('3000')
    await page.getByRole('button', { name: 'Save plan' }).click()

    await page.assertPath(route('plans.index'))
    const [atThisSchool] = await cataloguePlans(school)
    const [atOtherSchool] = await cataloguePlans(otherSchool)
    assert.equal(atThisSchool.fee.raw, 300_000)
    assert.equal(atOtherSchool.fee.raw, 340_000)
  })

  test('hiding a plan for the school removes it from the catalogue', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, school, level } = await adminWithWatersmart()
    const plan = await watersmartHalf(school.organisationId, level.id)
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.edit', { id: plan.id }))
    await page.getByLabel('On the website at this school').uncheck()
    await page.getByRole('button', { name: 'Save plan' }).click()

    await page.assertPath(route('plans.index'))
    const row = page.getByRole('row', { name: /Half/ })
    await page.assertVisible(row.getByText('Hidden'))
    assert.lengthOf(await cataloguePlans(school), 0)
  })

  test('removing an unused plan deletes it', async ({ visit, route, browserContext, assert }) => {
    const { admin, school, level } = await adminWithWatersmart()
    const plan = await watersmartHalf(school.organisationId, level.id)
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.index'))
    await page.getByRole('button', { name: 'Remove Half' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove plan' }).click()

    await page.assertVisible(page.getByText('Plan Half deleted.'))
    assert.isNull(await Plan.find(plan.id))
  })

  test('removing a plan someone bought deactivates it; it can go back on sale, level fixed', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, school, level } = await adminWithWatersmart()
    const plan = await watersmartHalf(school.organisationId, level.id)
    await seedSwimYear(school)
    await new CustomerPurchaseService(
      new PaystackClient(),
      new PlanCatalogLookup()
    ).captureRegistration(await School.findOrFail(school.id), {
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
    await browserContext.loginAs(admin)

    const page = await visit(route('plans.index'))
    await page.getByRole('button', { name: 'Remove Half' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove plan' }).click()

    await page.assertVisible(
      page.getByText('Plan Half has been bought, so it was deactivated instead.')
    )
    await plan.refresh()
    assert.isFalse(plan.isActive)
    assert.lengthOf(await cataloguePlans(school), 0)

    // Back on sale from the edit form; a bought plan's level is read-only.
    const edit = await visit(route('plans.edit', { id: plan.id }))
    await edit.assertNotExists(edit.getByLabel('Cohort level'))
    await edit.assertVisible(
      edit.getByText("This plan has been bought, so its cohort level can't change.")
    )
    await edit.getByRole('switch', { name: 'On sale' }).check({ force: true })
    await edit.getByRole('button', { name: 'Save plan' }).click()

    await edit.assertPath(route('plans.index'))
    await plan.refresh()
    assert.isTrue(plan.isActive)
    assert.equal(plan.levelId, level.id)
    const plans = await cataloguePlans(school)
    assert.lengthOf(plans, 1)
    assert.equal(plans[0].publicId, plan.publicId)
  })

  test('Programs edit no longer shows a fee field', async ({ visit, route, browserContext }) => {
    const { admin, program } = await adminWithWatersmart()
    await browserContext.loginAs(admin)

    const page = await visit(route('programs.edit', { id: program.id }))
    await page.assertNotExists(page.getByText(/GHS/))
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.assertVisible(page.getByLabel('Level name'))
    await page.assertNotExists(page.getByLabel('Fee (GHS)'))
  })
})
