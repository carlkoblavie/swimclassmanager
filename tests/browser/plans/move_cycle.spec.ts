import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import EnrollmentPlan from '#models/enrollment_plan'
import Plan from '#models/plan'
import SwimYear from '#models/swim_year'
import TermPayment from '#models/term_payment'
import ClassScheduleService from '#services/class_schedule_service'
import LessonSlotService from '#services/lesson_slot_service'
import { seedRoles, joinSchool, seedLinkedLevel, seedEnrolledChild } from '#tests/helpers'
import { PaymentStatus } from '#values/payment_status'
import { RoleName } from '#values/role'

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/**
 * A school in the middle of Cycle Two, with Cycle Three after it, a Level that runs 2 lessons
 * a cycle, and a child who bought a Half plan mid-cycle and paid for Cycle Two.
 */
async function setup() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const today = DateTime.now().startOf('day')
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: 'This year',
    startsOn: today.minus({ days: 60 }),
    endsOn: today.plus({ days: 160 }),
  })
  const [current, next] = await swimYear.related('terms').createMany([
    {
      name: 'Cycle Two',
      position: 1,
      startsOn: today.minus({ days: 60 }),
      endsOn: today.plus({ days: 40 }),
    },
    {
      name: 'Cycle Three',
      position: 2,
      startsOn: today.plus({ days: 50 }),
      endsOn: today.plus({ days: 150 }),
    },
  ])
  const linked = await seedLinkedLevel(school, { classesCount: 2 })
  const half = await Plan.create({
    organisationId: school.organisationId,
    levelId: linked.level.id,
    name: 'Half',
    description: null,
    lessonsPerCycle: 20,
    defaultFee: 150_000,
    position: 1,
    isActive: true,
    legacyLevelPublicId: null,
  })
  const { enrollment, learner } = await seedEnrolledChild({
    school,
    levelId: linked.level.id,
    swimYearId: swimYear.id,
    termId: current.id,
  })
  const plan = await EnrollmentPlan.create({
    enrollmentId: enrollment.id,
    termId: current.id,
    planId: half.id,
    price: half.defaultFee,
    currency: 'GHS',
    lessonsAllowed: 20,
    purchaseItemId: null,
  })
  await TermPayment.create({
    enrollmentId: enrollment.id,
    termId: current.id,
    amount: half.defaultFee,
    currency: 'GHS',
    status: PaymentStatus.PENDING,
  })
  return { manager, school, today, current, next, linked, learner, plan }
}

test.group('Mid-cycle purchases', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('"Move to next cycle" on the learner page moves the plan and its payment', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, next, learner, plan } = await setup()
    await browserContext.loginAs(manager)

    const page = await visit(route('learners.show', { id: learner.id }))
    await page.assertVisible(page.getByText('Cycle Two · Half'))
    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Move to next cycle' }).click()

    await page.assertVisible(page.getByText('Plan moved to Cycle Three.').first())
    await page.assertVisible(page.getByText('Cycle Three · Half'))
    await plan.refresh()
    assert.equal(plan.termId, next.id)
    const payments = await TermPayment.query().where('enrollmentId', plan.enrollmentId)
    assert.deepEqual(
      payments.map((payment) => payment.termId),
      [next.id]
    )
  })

  test('make-up lessons can be scheduled past the class’s lessons for the cycle', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, school, today, current, linked } = await setup()
    const curriculumClass = linked.curriculumClasses[0][0]
    // The class's 2 regular lessons this cycle, already held.
    const start = today.minus({ days: 30 })
    const { swimmingClass } = await new ClassScheduleService(new LessonSlotService()).schedule(
      school,
      {
        termId: current.id,
        levelId: linked.level.id,
        curriculumClassId: curriculumClass.id,
        startDate: start,
        endDate: start.plus({ days: 7 }),
        startTime: '09:00',
        weekdays: [start.weekday],
      }
    )
    await browserContext.loginAs(manager)

    const page = await visit(
      route(
        'programs.index',
        {},
        { qs: { termId: current.id, levelId: linked.level.id, classId: curriculumClass.id } }
      )
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })
    const tomorrow = today.plus({ days: 1 })
    await details.getByRole('button', { name: 'Schedule lessons' }).click()
    await details.getByLabel('Start date').fill(tomorrow.toISODate()!)
    await details.getByLabel('End date').fill(tomorrow.toISODate()!)
    await details.getByLabel(WEEKDAY_LABELS[tomorrow.weekday - 1], { exact: true }).check()
    await details.getByLabel('Make-up lessons').check()
    await details.getByRole('button', { name: 'Save' }).click()

    await page.assertVisible(page.getByText('1 lesson generated.').first())
    await page.assertVisible(details.getByText(/^Make-up/))
    const rows = await db
      .from('class_lessons')
      .where('swimming_class_id', swimmingClass.id)
      .orderBy('date')
      .select('is_makeup')
    assert.deepEqual(
      rows.map((row) => Boolean(row.is_makeup)),
      [false, false, true]
    )
  }).skip(true, 'The make-up lesson option is hidden for now')
})
