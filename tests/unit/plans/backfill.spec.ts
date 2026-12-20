import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Program from '#models/program'
import Level from '#models/level'
import SchoolLevelSetting from '#models/school_level_setting'
import SwimYear from '#models/swim_year'
import Signup from '#models/signup'
import Enrollment from '#models/enrollment'
import Purchase from '#models/purchase'
import PurchaseItem from '#models/purchase_item'
import Plan from '#models/plan'
import SchoolPlanSetting from '#models/school_plan_setting'
import EnrollmentPlan from '#models/enrollment_plan'
import PlanBackfillService from '#services/plan_backfill_service'
import { EnrollmentStatus } from '#values/enrollment_status'

async function makeLevel(organisationId: number, overrides: Partial<Level> = {}) {
  const program = await Program.create({
    organisationId,
    name: 'Watersmart',
    code: `PRG${Math.floor(Math.random() * 1_000_000)}`,
    description: 'A program',
  })

  return Level.create({
    programId: program.id,
    code: `LVL${Math.floor(Math.random() * 1_000_000)}`,
    name: 'Review Focus 2',
    ageGroup: '4-7',
    audience: 'child',
    description: 'A level',
    defaultFee: 600_000,
    capacity: 10,
    classesCount: 10,
    ...overrides,
  })
}

async function makeEnrollment(opts: {
  schoolId: number
  levelId: number
  swimYearId: number
  termId: number | null
  price: number
}) {
  const signup = await Signup.create({
    schoolId: opts.schoolId,
    contactName: 'Parent',
    contactEmail: `parent-${Math.random()}@example.com`,
    contactPhone: '0555000111',
    whatsapp: null,
    message: null,
  })
  const learner = await signup.related('learners').create({
    firstName: 'Kid',
    lastName: 'One',
    dateOfBirth: DateTime.fromISO('2018-01-01'),
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  })

  const enrollment = await Enrollment.create({
    schoolId: opts.schoolId,
    levelId: opts.levelId,
    swimYearId: opts.swimYearId,
    learnerId: learner.id,
    termId: opts.termId,
    status: EnrollmentStatus.ACTIVE,
    price: opts.price,
    currency: 'GHS',
  })

  return { enrollment, learner, signup }
}

test.group('Plan backfill', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('seeds a plan from the level, a school setting override, and an enrollment plan with a purchase item', async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
    const level = await makeLevel(organisation.id, {
      name: 'Review Focus 2',
      defaultFee: 600_000,
      classesCount: 10,
      description: 'Review Focus 2 level',
    })

    await SchoolLevelSetting.create({
      schoolId: school.id,
      levelId: level.id,
      fee: 550_000,
      available: true,
    })

    const swimYear = await SwimYear.create({
      schoolId: school.id,
      name: '2026',
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-12-31'),
    })
    const term = await swimYear.related('terms').create({
      name: 'Cycle One',
      position: 1,
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-03-31'),
    })

    const { enrollment, signup } = await makeEnrollment({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      price: 550_000,
    })

    const purchase = await Purchase.create({
      schoolId: school.id,
      signupId: signup.id,
      swimYearId: swimYear.id,
      currency: 'GHS',
      status: 'paid',
      totalAmount: 550_000,
    })
    const purchaseItem = await PurchaseItem.create({
      purchaseId: purchase.id,
      enrollmentId: enrollment.id,
      learnerId: enrollment.learnerId,
      levelId: level.id,
      levelName: level.name,
      levelPublicId: level.publicId!,
      amount: 550_000,
      currency: 'GHS',
    })

    const service = new PlanBackfillService()
    const summary = await service.backfill(organisation.id)

    assert.equal(summary.created, 1)
    assert.equal(summary.plansSkipped, 0)
    assert.equal(summary.schoolPlanSettingsCreated, 1)
    assert.equal(summary.enrollmentPlansCreated, 1)
    assert.equal(summary.enrollmentsSkippedNoTerm, 0)

    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    assert.equal(plan.name, 'Review Focus 2')
    assert.equal(plan.defaultFee, 600_000)
    assert.equal(plan.lessonsPerCycle, 10)
    assert.equal(plan.description, 'Review Focus 2 level')
    assert.equal(plan.organisationId, organisation.id)
    assert.equal(plan.legacyLevelPublicId, level.publicId)
    assert.isTrue(plan.isActive)

    const schoolPlanSetting = await SchoolPlanSetting.query()
      .where('planId', plan.id)
      .where('schoolId', school.id)
      .firstOrFail()
    assert.equal(schoolPlanSetting.fee, 550_000)
    assert.isTrue(schoolPlanSetting.available)

    const enrollmentPlan = await EnrollmentPlan.query()
      .where('enrollmentId', enrollment.id)
      .firstOrFail()
    assert.equal(enrollmentPlan.termId, term.id)
    assert.equal(enrollmentPlan.planId, plan.id)
    assert.equal(enrollmentPlan.price, 550_000)
    assert.equal(enrollmentPlan.lessonsAllowed, 10)
    assert.equal(enrollmentPlan.purchaseItemId, purchaseItem.id)

    // Running again creates nothing new.
    const secondSummary = await service.backfill(organisation.id)
    assert.equal(secondSummary.created, 0)
    assert.equal(secondSummary.plansSkipped, 1)
    assert.equal(secondSummary.schoolPlanSettingsCreated, 0)
    assert.equal(secondSummary.schoolPlanSettingsSkipped, 1)
    assert.equal(secondSummary.enrollmentPlansCreated, 0)
    assert.equal(secondSummary.enrollmentPlansSkipped, 1)

    const plans = await Plan.query().where('levelId', level.id)
    assert.lengthOf(plans, 1)
    const enrollmentPlans = await EnrollmentPlan.query().where('enrollmentId', enrollment.id)
    assert.lengthOf(enrollmentPlans, 1)
  })

  test('a level that already has a plan is skipped, but its enrolments still get backfilled', async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
    const level = await makeLevel(organisation.id)

    const existingPlan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Full',
      description: null,
      lessonsPerCycle: 30,
      defaultFee: 600_000,
      position: 1,
      isActive: true,
      legacyLevelPublicId: null,
    })

    const swimYear = await SwimYear.create({
      schoolId: school.id,
      name: '2026',
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-12-31'),
    })
    const term = await swimYear.related('terms').create({
      name: 'Cycle One',
      position: 1,
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-03-31'),
    })

    const { enrollment } = await makeEnrollment({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      price: 600_000,
    })

    const service = new PlanBackfillService()
    const summary = await service.backfill(organisation.id)

    assert.equal(summary.created, 0)
    assert.equal(summary.plansSkipped, 1)
    assert.equal(summary.enrollmentPlansCreated, 1)

    const plans = await Plan.query().where('levelId', level.id)
    assert.lengthOf(plans, 1)
    assert.equal(plans[0].id, existingPlan.id)

    const enrollmentPlan = await EnrollmentPlan.query()
      .where('enrollmentId', enrollment.id)
      .firstOrFail()
    assert.equal(enrollmentPlan.planId, existingPlan.id)
  })

  test('an enrolment with no term_id is skipped and counted, not errored', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
    const level = await makeLevel(organisation.id)

    const swimYear = await SwimYear.create({
      schoolId: school.id,
      name: '2026',
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-12-31'),
    })

    const { enrollment } = await makeEnrollment({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: null,
      price: 600_000,
    })

    const service = new PlanBackfillService()
    const summary = await service.backfill(organisation.id)

    assert.equal(summary.created, 1)
    assert.equal(summary.enrollmentPlansCreated, 0)
    assert.equal(summary.enrollmentsSkippedNoTerm, 1)

    const enrollmentPlans = await EnrollmentPlan.query().where('enrollmentId', enrollment.id)
    assert.lengthOf(enrollmentPlans, 0)
  })

  test('scoping to another organisation leaves this one untouched', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const otherOrganisation = await OrganisationFactory.create()
    await makeLevel(organisation.id)

    const service = new PlanBackfillService()
    const summary = await service.backfill(otherOrganisation.id)

    assert.equal(summary.created, 0)
    const plans = await Plan.query().where('organisationId', organisation.id)
    assert.lengthOf(plans, 0)
  })
})
