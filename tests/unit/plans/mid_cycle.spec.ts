import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime, Settings } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import Plan from '#models/plan'
import SwimYear from '#models/swim_year'
import TermPayment from '#models/term_payment'
import ClassScheduleService from '#services/class_schedule_service'
import CustomerPurchaseService from '#services/customer_purchase_service'
import EnrollmentPlanCycleService from '#services/enrollment_plan_cycle_service'
import LessonBookingService from '#services/lesson_booking_service'
import LessonSlotService from '#services/lesson_slot_service'
import PaystackClient from '#services/paystack_client'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import PlanUsageService from '#services/plan_usage_service'
import { purchaseCycle } from '#services/school_cycles'
import { seedRoles, joinSchool, seedLinkedLevel, seedEnrolledChild } from '#tests/helpers'
import { PaymentStatus } from '#values/payment_status'
import { RoleName } from '#values/role'

const date = (iso: string) => DateTime.fromISO(iso)

/** The 2026/27 swim year: three cycles with breaks between them. */
const CYCLES = [
  { name: 'Cycle One', position: 1, startsOn: date('2026-09-07'), endsOn: date('2026-12-18') },
  { name: 'Cycle Two', position: 2, startsOn: date('2027-01-11'), endsOn: date('2027-04-02') },
  { name: 'Cycle Three', position: 3, startsOn: date('2027-04-26'), endsOn: date('2027-07-23') },
]

async function seedSwimYear(schoolId: number) {
  const swimYear = await SwimYear.create({
    schoolId,
    name: '2026/27',
    startsOn: date('2026-09-01'),
    endsOn: date('2027-07-31'),
  })
  const [one, two, three] = await swimYear.related('terms').createMany(CYCLES)
  return { swimYear, one, two, three }
}

test.group('A purchase is for the cycle it is made in', () => {
  test('the cycle running today, else the next to start, else none', ({ assert }) => {
    const cycleOn = (iso: string) => purchaseCycle(CYCLES, date(iso))?.name ?? null

    assert.equal(cycleOn('2027-01-20'), 'Cycle Two')
    assert.equal(cycleOn('2027-01-11'), 'Cycle Two')
    assert.equal(cycleOn('2027-04-02'), 'Cycle Two')
    // Between cycles, and before the year's first cycle, the next one to start.
    assert.equal(cycleOn('2027-04-10'), 'Cycle Three')
    assert.equal(cycleOn('2026-09-01'), 'Cycle One')
    assert.isNull(cycleOn('2027-07-24'))
  })
})

test.group('Buying a plan mid-cycle', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.teardown(() => {
    Settings.now = () => Date.now()
  })

  test('a Half bought on 20 Jan 2027 is for Cycle Two with all 20 lessons', async ({ assert }) => {
    const purchasedAt = date('2027-01-20T10:00:00').toMillis()
    Settings.now = () => purchasedAt
    const organisation = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
    const { two } = await seedSwimYear(school.id)
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const level = await program.related('levels').create({
      code: 'P01L01',
      name: 'Water confidence',
      ageGroup: '4-7',
      description: 'Level description',
      defaultFee: 6_000,
      capacity: 10,
      classesCount: 10,
      audience: 'child',
    })
    const half = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Half',
      description: null,
      lessonsPerCycle: 20,
      defaultFee: 9_000,
      position: 1,
      isActive: true,
    })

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
          planPublicId: half.publicId,
          firstName: 'Kofi',
          lastName: 'Mensah',
          dateOfBirth: date('2018-01-01'),
          gender: 'Male',
          nationality: 'Ghanaian',
          residentialLocation: 'Accra',
          medicalInfo: 'None',
          swimmingExperience: 'Beginner',
        },
      ],
    } as any)

    const enrollment = await Enrollment.firstOrFail()
    const plan = await EnrollmentPlan.findByOrFail('enrollmentId', enrollment.id)
    assert.equal(plan.termId, two.id)
    assert.equal(plan.lessonsAllowed, 20)
    const payments = await TermPayment.query().where('enrollmentId', enrollment.id)
    assert.deepEqual(
      payments.map((payment) => payment.termId),
      [two.id]
    )
  })
})

/**
 * A school in the 2026/27 year with a Level that runs 2 lessons per cycle, a child on it and
 * a 3-lesson plan for Cycle Two, paid for in Cycle Two.
 */
async function seedChildOnPlan() {
  await seedRoles()
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const { swimYear, two, three } = await seedSwimYear(school.id)
  const linked = await seedLinkedLevel(school, { classesCount: 2 })
  const { enrollment } = await seedEnrolledChild({
    school,
    levelId: linked.level.id,
    swimYearId: swimYear.id,
    termId: two.id,
  })
  const plan = await Plan.create({
    organisationId: school.organisationId,
    levelId: linked.level.id,
    name: 'Trial',
    description: null,
    lessonsPerCycle: 3,
    defaultFee: 90_000,
    position: 1,
    isActive: true,
  })
  const givePlan = (termId: number) =>
    EnrollmentPlan.create({
      enrollmentId: enrollment.id,
      termId,
      planId: plan.id,
      price: 90_000,
      currency: 'GHS',
      lessonsAllowed: 3,
      purchaseItemId: null,
    })
  const twoPlan = await givePlan(two.id)
  await TermPayment.create({
    enrollmentId: enrollment.id,
    termId: two.id,
    amount: 90_000,
    currency: 'GHS',
    status: PaymentStatus.PENDING,
  })
  return { school, two, three, enrollment, linked, twoPlan, givePlan }
}

test.group('Make-up lessons and moving a plan to the next cycle', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('make-ups are outside the class cap but count against the plan', async ({ assert }) => {
    const { school, two, enrollment, linked, twoPlan } = await seedChildOnPlan()
    const scheduling = new ClassScheduleService(new LessonSlotService())
    const slot = {
      levelId: linked.level.id,
      curriculumClassId: linked.curriculumClasses[0][0].id,
      termId: two.id,
      startTime: '09:00',
    }
    // The Level's 2 regular lessons for the cycle: two Saturdays.
    const regular = await scheduling.schedule(school, {
      ...slot,
      startDate: date('2027-01-16'),
      endDate: date('2027-01-23'),
      weekdays: [6],
    })
    assert.lengthOf(regular.lessons, 2)
    // A third regular lesson is past the cap.
    await assert.rejects(() =>
      scheduling.schedule(school, {
        ...slot,
        startDate: date('2027-01-26'),
        endDate: date('2027-01-26'),
        weekdays: [2],
      })
    )
    // Two Tuesday make-ups are not.
    const makeups = await scheduling.schedule(school, {
      ...slot,
      startDate: date('2027-01-26'),
      endDate: date('2027-02-02'),
      weekdays: [2],
      isMakeup: true,
    })
    assert.deepEqual(
      makeups.lessons.map((lesson) => lesson.isMakeup),
      [true, true]
    )

    const bookings = new LessonBookingService()
    const [first, second] = regular.lessons.map((lesson) => lesson.id)
    await bookings.book(school, enrollment.id, [first, second, makeups.lessons[0].id])
    await assert.rejects(
      () => bookings.book(school, enrollment.id, [makeups.lessons[1].id]),
      'Kofi Mensah has 0 lessons left on this plan for Cycle Two.'
    )
    const usage = await new PlanUsageService().usage(twoPlan.id)
    assert.deepInclude(usage, { allowed: 3, used: 3, left: 0 })
  })

  test('"Move to next cycle" moves the plan and its payment to Cycle Three', async ({ assert }) => {
    const { school, three, enrollment, twoPlan } = await seedChildOnPlan()

    const next = await new EnrollmentPlanCycleService().moveToNextCycle(school, twoPlan.id)

    assert.equal(next.id, three.id)
    await twoPlan.refresh()
    assert.equal(twoPlan.termId, three.id)
    const payments = await TermPayment.query().where('enrollmentId', enrollment.id)
    assert.deepEqual(
      payments.map((payment) => payment.termId),
      [three.id]
    )
    await enrollment.refresh()
    assert.equal(enrollment.termId, three.id)
  })

  test('moving is refused when the child already has a Cycle Three plan', async ({ assert }) => {
    const { school, two, three, twoPlan, givePlan } = await seedChildOnPlan()
    await givePlan(three.id)

    await assert.rejects(
      () => new EnrollmentPlanCycleService().moveToNextCycle(school, twoPlan.id),
      'This child already has a plan for Cycle Three.'
    )
    await twoPlan.refresh()
    assert.equal(twoPlan.termId, two.id)
  })

  test('moving is refused while the child is on lessons in the cycle', async ({ assert }) => {
    const { school, two, enrollment, linked, twoPlan } = await seedChildOnPlan()
    const { lessons } = await new ClassScheduleService(new LessonSlotService()).schedule(school, {
      levelId: linked.level.id,
      curriculumClassId: linked.curriculumClasses[0][0].id,
      termId: two.id,
      startTime: '09:00',
      startDate: date('2027-01-16'),
      endDate: date('2027-01-16'),
      weekdays: [6],
    })
    await new LessonBookingService().book(school, enrollment.id, [lessons[0].id])

    await assert.rejects(
      () => new EnrollmentPlanCycleService().moveToNextCycle(school, twoPlan.id),
      'This child is scheduled on lessons in Cycle Two. Take them off those lessons first.'
    )
    const rows = await db.from('enrollment_plans').where('id', twoPlan.id).select('term_id')
    assert.equal(Number(rows[0].term_id), two.id)
  })
})
