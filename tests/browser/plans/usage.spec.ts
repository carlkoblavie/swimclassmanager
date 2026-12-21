import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import EnrollmentPlan from '#models/enrollment_plan'
import LessonAttendance from '#models/lesson_attendance'
import Plan from '#models/plan'
import type School from '#models/school'
import SwimYear from '#models/swim_year'
import ClassScheduleService from '#services/class_schedule_service'
import LessonBookingService from '#services/lesson_booking_service'
import LessonSlotService from '#services/lesson_slot_service'
import { seedRoles, joinSchool, seedLinkedLevel, seedEnrolledChild } from '#tests/helpers'
import { AttendanceStatus } from '#values/attendance_status'
import { RoleName } from '#values/role'

/**
 * A school whose current cycle ends in ten days (so the renewal warning shows) followed by a
 * next cycle, and a Level class with a lesson every day of the current cycle.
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
    endsOn: today.plus({ days: 120 }),
  })
  const [current, next] = await swimYear.related('terms').createMany([
    {
      name: 'Cycle Two',
      position: 1,
      startsOn: today.minus({ days: 60 }),
      endsOn: today.plus({ days: 10 }),
    },
    {
      name: 'Cycle Three',
      position: 2,
      startsOn: today.plus({ days: 20 }),
      endsOn: today.plus({ days: 100 }),
    },
  ])
  const linked = await seedLinkedLevel(school, { classesCount: 200 })
  const curriculumClass = linked.curriculumClasses[0][0]
  const { swimmingClass, lessons } = await new ClassScheduleService(
    new LessonSlotService()
  ).schedule(school, {
    termId: current.id,
    levelId: linked.level.id,
    curriculumClassId: curriculumClass.id,
    startDate: current.startsOn,
    endDate: current.endsOn,
    startTime: '09:00',
    weekdays: [1, 2, 3, 4, 5, 6, 7],
  })

  const makePlan = (name: string, lessonsPerCycle: number) =>
    Plan.create({
      organisationId: school.organisationId,
      levelId: linked.level.id,
      name,
      description: null,
      lessonsPerCycle,
      defaultFee: 100_000,
      position: 1,
      isActive: true,
      legacyLevelPublicId: null,
    })
  const full = await makePlan('Full', 30)
  const half = await makePlan('Half', 20)
  const quarter = await makePlan('Quarter', 10)

  /** A child on the Level holding `plan` for a cycle, scheduled on `booked` lessons. */
  const child = async (
    firstName: string,
    plan: Plan,
    booked: number,
    opts: { termId?: number; missed?: number } = {}
  ) => {
    const { enrollment, learner } = await seedEnrolledChild({
      school,
      levelId: linked.level.id,
      swimYearId: swimYear.id,
      firstName,
      termId: current.id,
    })
    await EnrollmentPlan.create({
      enrollmentId: enrollment.id,
      termId: opts.termId ?? current.id,
      planId: plan.id,
      price: plan.defaultFee,
      currency: 'GHS',
      lessonsAllowed: plan.lessonsPerCycle,
      purchaseItemId: null,
    })
    const chosen = lessons.slice(0, booked)
    if (chosen.length > 0) {
      await new LessonBookingService().book(
        school as School,
        enrollment.id,
        chosen.map((lesson) => lesson.id)
      )
    }
    for (const lesson of chosen.slice(0, opts.missed ?? 0)) {
      await LessonAttendance.create({
        classLessonId: lesson.id,
        learnerId: learner.id,
        status: AttendanceStatus.ABSENT,
      })
    }
    return { enrollment, learner }
  }

  /** The class's selection in the Programs tree, on the current cycle. */
  const classQs = { termId: current.id, levelId: linked.level.id, classId: curriculumClass.id }

  return {
    manager,
    school,
    current,
    next,
    full,
    half,
    quarter,
    child,
    classQs,
    swimmingClass,
  }
}

test.group('Plan usage', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('the class roster shows each child’s usage, warnings and a plan filter', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, next, full, half, quarter, child, classQs } = await setup()
    await child('Ama', full, 14, { missed: 2 })
    await child('Kojo', quarter, 9)
    const { enrollment: esiEnrolment } = await child('Esi', half, 3)
    // Esi already bought a plan for the next cycle: no renewal warning for her.
    await EnrollmentPlan.create({
      enrollmentId: esiEnrolment.id,
      termId: next.id,
      planId: half.id,
      price: half.defaultFee,
      currency: 'GHS',
      lessonsAllowed: 20,
      purchaseItemId: null,
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index', {}, { qs: classQs }))
    const row = (name: string) => page.getByRole('row').filter({ hasText: name })

    await page.assertVisible(row('Ama Mensah').getByText('14 / 30 · 2 missed · 16 left'))
    await page.assertVisible(row('Kojo Mensah').getByText('9 / 10 · 0 missed · 1 left'))
    await page.assertVisible(row('Kojo Mensah').getByText('1 left', { exact: true }))
    // Ten days before the cycle ends: Ama and Kojo have no plan for Cycle Three, Esi has.
    await page.assertVisible(row('Ama Mensah').getByText('No plan for next cycle'))
    await page.assertVisible(row('Kojo Mensah').getByText('No plan for next cycle'))
    await page.assertNotExists(row('Esi Mensah').getByText('No plan for next cycle'))

    await page.getByLabel('Plan', { exact: true }).first().click()
    await page.getByRole('option', { name: 'Plan: Half' }).click()
    await page.assertVisible(row('Esi Mensah'))
    await page.assertNotExists(row('Ama Mensah'))
    await page.assertNotExists(row('Kojo Mensah'))
  })

  test('scheduling a child past their plan from the roster is refused with what is left', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, quarter, child, classQs, swimmingClass } = await setup()
    // Kojo's Quarter plan is used up: all 10 lessons scheduled.
    const { enrollment } = await child('Kojo', quarter, 10)
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index', {}, { qs: classQs }))
    await page.getByLabel('Schedule a child').first().click()
    await page.getByRole('option', { name: 'Kojo Mensah' }).click()
    await page.getByLabel('Onto').first().click()
    await page.getByRole('option', { name: /^Mondays at 9:00 AM/ }).click()
    await page.getByRole('button', { name: 'Schedule', exact: true }).click()

    await page.assertVisible(
      page.getByText(/Kojo Mensah has 0 lessons left on this plan for Cycle Two/).first()
    )
    const booked = await db
      .from('enrollment_lessons')
      .join('class_lessons', 'class_lessons.id', 'enrollment_lessons.class_lesson_id')
      .where('enrollment_lessons.enrollment_id', enrollment.id)
      .where('class_lessons.swimming_class_id', swimmingClass.id)
    assert.lengthOf(booked, 10)
  })

  test('the learner and enrolment pages show the plan’s usage', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, full, child } = await setup()
    const { learner } = await child('Ama', full, 14, { missed: 2 })
    await browserContext.loginAs(manager)

    const learnerPage = await visit(route('learners.show', { id: learner.id }))
    await learnerPage.assertVisible(learnerPage.getByText('Cycle Two · Full'))
    await learnerPage.assertVisible(learnerPage.getByText('14 / 30 · 2 missed · 16 left'))

    const enrolmentPage = await visit(route('enrolment.index'))
    await enrolmentPage.assertVisible(
      enrolmentPage.getByText('14 / 30 · 2 missed · 16 left').first()
    )
  })
})
