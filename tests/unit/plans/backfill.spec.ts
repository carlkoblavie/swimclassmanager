import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import BackfillPlans from '../../../commands/backfill_plans.js'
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
  const suffix = Math.floor(Math.random() * 1_000_000)
  const program = await Program.create({
    organisationId,
    name: `Watersmart ${suffix}`,
    code: `PRG${suffix}`,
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
    const summary = await service.seedForDeploy(organisation.id)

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
    const secondSummary = await service.backfill({ organisationId: organisation.id })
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
    const summary = await service.backfill({ organisationId: organisation.id })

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
    const summary = await service.seedForDeploy(organisation.id)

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
    const summary = await service.seedForDeploy(otherOrganisation.id)

    assert.equal(summary.created, 0)
    const plans = await Plan.query().where('organisationId', organisation.id)
    assert.lengthOf(plans, 0)
  })
})

async function runBackfillCommand(args: string[]) {
  const command = await ace.create(BackfillPlans, args)
  command.ui.switchMode('raw')
  await command.exec()
  return command
}

function commandOutput(command: BackfillPlans) {
  return command.ui.logger
    .getLogs()
    .map((entry) => entry.message)
    .join('\n')
}

async function makeTerm(schoolId: number) {
  const swimYear = await SwimYear.create({
    schoolId,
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
  return { swimYear, term }
}

test.group('plans:backfill command', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.timeout(20000)

  test('by default creates no plan for a level added after the deploy seeding', async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    await makeLevel(organisation.id)
    await new PlanBackfillService().seedForDeploy(organisation.id)

    const newLevel = await makeLevel(organisation.id, { name: 'New level', defaultFee: 0 })
    const pricedLevel = await makeLevel(organisation.id, { name: 'Priced level' })

    const command = await runBackfillCommand(['--organisation-id', String(organisation.id)])
    command.assertSucceeded()

    assert.lengthOf(await Plan.query().where('levelId', newLevel.id), 0)
    assert.lengthOf(await Plan.query().where('levelId', pricedLevel.id), 0)
    assert.include(commandOutput(command), 'Plans: none created. 1 level(s) have one, 2 have none')
  })

  test('by default adds enrollment_plans rows for enrolments taken after the first backfill', async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
    const level = await makeLevel(organisation.id)
    const { swimYear, term } = await makeTerm(school.id)
    const { enrollment: first } = await makeEnrollment({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      price: 600_000,
    })
    await new PlanBackfillService().seedForDeploy(organisation.id)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()

    // Taken during the deploy window, after the migration ran.
    const { enrollment: late } = await makeEnrollment({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      price: 550_000,
    })

    const command = await runBackfillCommand([])
    command.assertSucceeded()

    assert.lengthOf(await Plan.query().where('levelId', level.id), 1)
    assert.lengthOf(await EnrollmentPlan.query().where('enrollmentId', first.id), 1)
    const lateRow = await EnrollmentPlan.query().where('enrollmentId', late.id).firstOrFail()
    assert.equal(lateRow.planId, plan.id)
    assert.equal(lateRow.termId, term.id)
    assert.equal(lateRow.price, 550_000)
    assert.include(commandOutput(command), 'Enrollment plans: 1 created, 1 already had one.')
  })

  test('--create-plans skips fee-0 levels and creates inactive plans', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const freeLevel = await makeLevel(organisation.id, { name: 'Free level', defaultFee: 0 })
    const pricedLevel = await makeLevel(organisation.id, { name: 'Priced level' })

    const command = await runBackfillCommand([
      '--organisation-id',
      String(organisation.id),
      '--create-plans',
    ])
    command.assertSucceeded()

    assert.lengthOf(await Plan.query().where('levelId', freeLevel.id), 0)
    const plan = await Plan.query().where('levelId', pricedLevel.id).firstOrFail()
    assert.isFalse(plan.isActive)
    assert.equal(plan.defaultFee, 600_000)
    const text = commandOutput(command)
    assert.include(text, 'Plans: 1 created (inactive)')
    assert.include(text, 'Free level')
  })

  test('--create-plans --activate creates active plans', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const level = await makeLevel(organisation.id)

    const command = await runBackfillCommand(['--create-plans', '--activate'])
    command.assertSucceeded()

    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    assert.isTrue(plan.isActive)
  })

  test('--activate without --create-plans is refused', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const level = await makeLevel(organisation.id)

    const command = await runBackfillCommand(['--activate'])
    command.assertFailed()

    assert.lengthOf(await Plan.query().where('levelId', level.id), 0)
  })

  test('--dry-run reports what it would do and writes nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
    const level = await makeLevel(organisation.id, { name: 'Priced level' })
    await SchoolLevelSetting.create({
      schoolId: school.id,
      levelId: level.id,
      fee: 550_000,
      available: true,
    })
    const { swimYear, term } = await makeTerm(school.id)
    await makeEnrollment({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      price: 550_000,
    })

    const command = await runBackfillCommand(['--create-plans', '--dry-run'])
    command.assertSucceeded()

    assert.lengthOf(await Plan.all(), 0)
    assert.lengthOf(await SchoolPlanSetting.all(), 0)
    assert.lengthOf(await EnrollmentPlan.all(), 0)
    const text = commandOutput(command)
    assert.include(text, 'Dry run')
    assert.include(text, 'Plans: 1 would be created (inactive)')
    assert.include(text, 'Priced level')
    assert.include(text, 'School plan settings: 1 would be created')
    assert.include(text, 'Enrollment plans: 1 would be created')
  })
})
