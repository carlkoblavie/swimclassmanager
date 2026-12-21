import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { errors as vineErrors } from '@vinejs/vine'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import CustomerPurchaseException from '#exceptions/customer_purchase_exception'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import Plan from '#models/plan'
import type Program from '#models/program'
import Purchase from '#models/purchase'
import PurchaseItem from '#models/purchase_item'
import type School from '#models/school'
import SchoolLevelSetting from '#models/school_level_setting'
import SchoolPlanSetting from '#models/school_plan_setting'
import SwimYear from '#models/swim_year'
import TermPayment from '#models/term_payment'
import CustomerPurchaseService from '#services/customer_purchase_service'
import PaystackClient from '#services/paystack_client'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import { initializeCustomerPurchaseValidator } from '#validators/customer_purchase'

class FakePaystackClient extends PaystackClient {
  initialized: any[] = []

  async initialize(input: any) {
    this.initialized.push(input)
    return {
      authorizationUrl: `https://checkout.paystack.com/${input.reference}`,
      accessCode: `access_${input.reference}`,
      reference: input.reference,
      raw: { status: true },
    }
  }
}

function purchaseService(paystack: PaystackClient = new FakePaystackClient()) {
  return new CustomerPurchaseService(paystack, new PlanCatalogLookup())
}

async function seedSchoolWithYear() {
  const organisation = await OrganisationFactory.create()
  const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: '2026',
    startsOn: DateTime.now().minus({ months: 1 }),
    endsOn: DateTime.now().plus({ months: 6 }),
  })
  const term = await swimYear.related('terms').create({
    name: 'Term 1',
    position: 1,
    startsOn: DateTime.now().minus({ months: 1 }),
    endsOn: DateTime.now().plus({ months: 2 }),
  })
  await swimYear.related('terms').create({
    name: 'Term 2',
    position: 2,
    startsOn: DateTime.now().plus({ months: 2 }),
    endsOn: DateTime.now().plus({ months: 6 }),
  })
  return { organisation, school, swimYear, term }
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

/**
 * A level with its backfilled plan (legacy id = the level's public id, as the
 * live website still sends) plus a second, newer plan on the same level.
 */
async function seedLevelWithPlans(organisationId: number, school: School) {
  const program = await ProgramFactory.merge({ organisationId }).create()
  const level = await seedLevel(program)
  const backfilled = await Plan.create({
    organisationId,
    levelId: level.id,
    name: 'Aquatic therapy',
    description: null,
    lessonsPerCycle: 8,
    defaultFee: 7_000,
    position: 1,
    isActive: true,
    legacyLevelPublicId: level.publicId,
  })
  await SchoolPlanSetting.create({
    schoolId: school.id,
    planId: backfilled.id,
    fee: 7_500,
    available: true,
  })
  const twiceWeekly = await Plan.create({
    organisationId,
    levelId: level.id,
    name: 'Aquatic therapy, twice weekly',
    description: null,
    lessonsPerCycle: 16,
    defaultFee: 12_000,
    position: 2,
    isActive: true,
  })
  return { program, level, backfilled, twiceWeekly }
}

function learner(product: { levelPublicId: string } | { planPublicId: string }) {
  return {
    ...product,
    firstName: 'Kofi',
    lastName: 'Mensah',
    dateOfBirth: DateTime.fromISO('2018-01-01'),
    gender: 'Male' as const,
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
    swimmingExperience: 'Beginner',
  }
}

function checkout(product: { levelPublicId: string } | { planPublicId: string }) {
  return {
    contactName: 'Ama Mensah',
    contactEmail: 'ama@example.com',
    contactPhone: '0555000111',
    whatsapp: '0555000111',
    learners: [learner(product)],
  } as any
}

const context = { organisationSlug: 'org', schoolSlug: 'school' }

test.group('Purchases resolve to plans', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('an old level public id buys its backfilled plan', async ({ assert }) => {
    const { organisation, school, term } = await seedSchoolWithYear()
    const { level, backfilled } = await seedLevelWithPlans(organisation.id, school)

    await purchaseService().captureRegistration(
      school,
      checkout({ levelPublicId: level.publicId! })
    )

    const enrollment = await Enrollment.firstOrFail()
    assert.equal(enrollment.levelId, level.id)
    assert.equal(enrollment.price, 7_500)

    const payments = await TermPayment.query().where('enrollmentId', enrollment.id)
    assert.deepEqual(
      payments.map((payment) => payment.amount),
      [7_500]
    )

    const item = await PurchaseItem.firstOrFail()
    assert.equal(item.amount, 7_500)
    assert.equal(item.planId, backfilled.id)
    assert.equal(item.planName, backfilled.name)
    assert.equal(item.levelId, level.id)
    assert.equal(item.levelPublicId, level.publicId)
    assert.equal(item.levelName, level.name)

    const plans = await EnrollmentPlan.query().where('enrollmentId', enrollment.id)
    assert.lengthOf(plans, 1)
    assert.equal(plans[0].termId, term.id)
    assert.equal(plans[0].planId, backfilled.id)
    assert.equal(plans[0].price, 7_500)
    assert.equal(plans[0].currency, 'GHS')
    assert.equal(plans[0].lessonsAllowed, 8)
    assert.equal(plans[0].purchaseItemId, item.id)
  })

  test('a plan public id buys that plan through a Paystack checkout', async ({ assert }) => {
    const { organisation, school, term } = await seedSchoolWithYear()
    const { level, twiceWeekly } = await seedLevelWithPlans(organisation.id, school)
    const paystack = new FakePaystackClient()

    const result = await purchaseService(paystack).initialize(
      school,
      checkout({ planPublicId: twiceWeekly.publicId }),
      context
    )

    assert.equal(result.purchase.totalAmount, 12_000)
    assert.equal(paystack.initialized[0].amount, 12_000)
    assert.deepEqual(paystack.initialized[0].metadata.levelPublicIds, [level.publicId])

    const enrollment = await Enrollment.firstOrFail()
    assert.equal(enrollment.levelId, level.id)
    assert.equal(enrollment.price, 12_000)

    const item = await PurchaseItem.firstOrFail()
    assert.equal(item.planId, twiceWeekly.id)
    assert.equal(item.planName, twiceWeekly.name)
    assert.equal(item.levelPublicId, level.publicId)

    const plans = await EnrollmentPlan.query().where('enrollmentId', enrollment.id)
    assert.lengthOf(plans, 1)
    assert.equal(plans[0].termId, term.id)
    assert.equal(plans[0].planId, twiceWeekly.id)
    assert.equal(plans[0].price, 12_000)
    assert.equal(plans[0].lessonsAllowed, 16)
    assert.equal(plans[0].purchaseItemId, item.id)
  })

  test('a plan unavailable at the school is refused', async ({ assert }) => {
    const { organisation, school } = await seedSchoolWithYear()
    const { twiceWeekly } = await seedLevelWithPlans(organisation.id, school)
    await SchoolPlanSetting.create({
      schoolId: school.id,
      planId: twiceWeekly.id,
      fee: null,
      available: false,
    })

    await assert.rejects(
      () =>
        purchaseService().captureRegistration(
          school,
          checkout({ planPublicId: twiceWeekly.publicId })
        ),
      CustomerPurchaseException
    )
    assert.lengthOf(await Enrollment.all(), 0)
  })

  test("another organisation's plan is refused", async ({ assert }) => {
    const { school } = await seedSchoolWithYear()
    const foreignOrganisation = await OrganisationFactory.create()
    const { twiceWeekly } = await seedLevelWithPlans(foreignOrganisation.id, school)

    await assert.rejects(
      () =>
        purchaseService().initialize(
          school,
          checkout({ planPublicId: twiceWeekly.publicId }),
          context
        ),
      CustomerPurchaseException
    )
    assert.lengthOf(await Enrollment.all(), 0)
  })

  test('a level with no active plan is refused: it is not on sale', async ({ assert }) => {
    const { organisation, school } = await seedSchoolWithYear()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await seedLevel(program)
    await SchoolLevelSetting.create({ schoolId: school.id, levelId: level.id, fee: 6_500 })

    await assert.rejects(
      () =>
        purchaseService().captureRegistration(school, checkout({ levelPublicId: level.publicId! })),
      CustomerPurchaseException
    )
    assert.lengthOf(await Enrollment.all(), 0)
    assert.lengthOf(await PurchaseItem.all(), 0)
    assert.lengthOf(await EnrollmentPlan.all(), 0)
  })
})

function checkoutFor(products: ({ levelPublicId: string } | { planPublicId: string })[]) {
  return {
    ...checkout(products[0]),
    learners: products.map((product, index) => ({
      ...learner(product),
      firstName: `Kofi ${index + 1}`,
    })),
  } as any
}

test.group('Purchases with two learners in one checkout', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('the same plan twice registers two enrolments at twice the fee', async ({ assert }) => {
    const { organisation, school, term } = await seedSchoolWithYear()
    const { level, twiceWeekly } = await seedLevelWithPlans(organisation.id, school)

    await purchaseService().captureRegistration(
      school,
      checkoutFor([{ planPublicId: twiceWeekly.publicId }, { planPublicId: twiceWeekly.publicId }])
    )

    const enrollments = await Enrollment.query().orderBy('id')
    assert.lengthOf(enrollments, 2)
    assert.notEqual(enrollments[0].learnerId, enrollments[1].learnerId)
    assert.deepEqual(
      enrollments.map((enrollment) => [enrollment.levelId, enrollment.price]),
      [
        [level.id, 12_000],
        [level.id, 12_000],
      ]
    )

    const purchase = await Purchase.firstOrFail()
    assert.equal(purchase.totalAmount, 24_000)

    const items = await PurchaseItem.query().orderBy('id')
    assert.deepEqual(
      items.map((item) => [item.enrollmentId, item.planId, item.amount]),
      enrollments.map((enrollment) => [enrollment.id, twiceWeekly.id, 12_000])
    )

    const plans = await EnrollmentPlan.query().orderBy('id')
    assert.deepEqual(
      plans.map((row) => [row.enrollmentId, row.planId, row.termId, row.purchaseItemId]),
      enrollments.map((enrollment, index) => [
        enrollment.id,
        twiceWeekly.id,
        term.id,
        items[index].id,
      ])
    )
  })

  test('a plan public id and an old level public id in one checkout each buy their plan', async ({
    assert,
  }) => {
    const { organisation, school } = await seedSchoolWithYear()
    const { level, backfilled, twiceWeekly } = await seedLevelWithPlans(organisation.id, school)

    await purchaseService().captureRegistration(
      school,
      checkoutFor([{ planPublicId: twiceWeekly.publicId }, { levelPublicId: level.publicId! }])
    )

    const enrollments = await Enrollment.query().orderBy('id')
    assert.deepEqual(
      enrollments.map((enrollment) => enrollment.price),
      [12_000, 7_500]
    )

    const purchase = await Purchase.firstOrFail()
    assert.equal(purchase.totalAmount, 19_500)

    const items = await PurchaseItem.query().orderBy('id')
    assert.deepEqual(
      items.map((item) => [item.planId, item.amount, item.levelPublicId]),
      [
        [twiceWeekly.id, 12_000, level.publicId],
        [backfilled.id, 7_500, level.publicId],
      ]
    )

    const plans = await EnrollmentPlan.query().orderBy('id')
    assert.deepEqual(
      plans.map((row) => [row.enrollmentId, row.planId, row.lessonsAllowed]),
      [
        [enrollments[0].id, twiceWeekly.id, 16],
        [enrollments[1].id, backfilled.id, 8],
      ]
    )
  })

  test('the same plan twice through Paystack charges twice the fee', async ({ assert }) => {
    const { organisation, school } = await seedSchoolWithYear()
    const { twiceWeekly } = await seedLevelWithPlans(organisation.id, school)
    const paystack = new FakePaystackClient()

    const result = await purchaseService(paystack).initialize(
      school,
      checkoutFor([{ planPublicId: twiceWeekly.publicId }, { planPublicId: twiceWeekly.publicId }]),
      context
    )

    assert.equal(result.purchase.totalAmount, 24_000)
    assert.equal(paystack.initialized[0].amount, 24_000)
    assert.lengthOf(await Enrollment.all(), 2)
    const plans = await EnrollmentPlan.all()
    assert.lengthOf(plans, 2)
    assert.isTrue(plans.every((row) => row.planId === twiceWeekly.id))
  })
})

test.group('Purchase validator: level or plan per learner', () => {
  const base = {
    contactName: 'Ama Mensah',
    contactEmail: 'ama@example.com',
    contactPhone: '0555000111',
    whatsapp: '0555000111',
  }
  const learnerFields = {
    firstName: 'Kofi',
    lastName: 'Mensah',
    dateOfBirth: '2018-01-01',
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  }
  const id = '6f1c2d6e-1a7b-4c8e-9f0a-1b2c3d4e5f60'

  test('accepts a levelPublicId', async ({ assert }) => {
    const output = await initializeCustomerPurchaseValidator.validate({
      ...base,
      learners: [{ ...learnerFields, levelPublicId: id }],
    })
    assert.deepInclude(output.learners![0], { levelPublicId: id })
  })

  test('accepts a planPublicId', async ({ assert }) => {
    const output = await initializeCustomerPurchaseValidator.validate({
      ...base,
      learners: [{ ...learnerFields, planPublicId: id }],
    })
    assert.deepInclude(output.learners![0], { planPublicId: id })
  })

  test('refuses a learner with neither or both', async ({ assert }) => {
    for (const product of [{}, { levelPublicId: id, planPublicId: id }]) {
      try {
        await initializeCustomerPurchaseValidator.validate({
          ...base,
          learners: [{ ...learnerFields, ...product }],
        })
        assert.fail('expected a validation error')
      } catch (error) {
        assert.instanceOf(error, vineErrors.E_VALIDATION_ERROR)
        assert.include(
          (error as any).messages[0].message,
          'Choose exactly one of levelPublicId or planPublicId'
        )
      }
    }
  })
})
