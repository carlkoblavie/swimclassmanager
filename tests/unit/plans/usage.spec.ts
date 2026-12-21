import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import EnrollmentPlan from '#models/enrollment_plan'
import LessonAttendance from '#models/lesson_attendance'
import Plan from '#models/plan'
import SwimYear from '#models/swim_year'
import ClassScheduleService from '#services/class_schedule_service'
import LessonBookingService from '#services/lesson_booking_service'
import LessonSlotService from '#services/lesson_slot_service'
import PlanUsageService from '#services/plan_usage_service'
import { seedRoles, joinSchool, seedLinkedLevel, seedEnrolledChild } from '#tests/helpers'
import { AttendanceStatus } from '#values/attendance_status'
import { RoleName } from '#values/role'

/**
 * A school whose current cycle runs from a week ago for 16 weeks, then a next cycle, and a
 * Level class with Saturday 9am and Tuesday 5pm lessons in both. A child on that Level.
 */
async function setup() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const start = DateTime.now().minus({ weeks: 1 }).startOf('day')
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: 'This year',
    startsOn: start,
    endsOn: start.plus({ weeks: 40 }),
  })
  const [current, next] = await swimYear.related('terms').createMany([
    { name: 'Cycle Two', position: 1, startsOn: start, endsOn: start.plus({ weeks: 16 }) },
    {
      name: 'Cycle Three',
      position: 2,
      startsOn: start.plus({ weeks: 17 }),
      endsOn: start.plus({ weeks: 30 }),
    },
  ])
  const linked = await seedLinkedLevel(school, { classesCount: 60 })
  const scheduling = new ClassScheduleService(new LessonSlotService())
  const slot = {
    levelId: linked.level.id,
    curriculumClassId: linked.curriculumClasses[0][0].id,
  }
  const saturdays = await scheduling.schedule(school, {
    ...slot,
    termId: current.id,
    startDate: current.startsOn,
    endDate: current.endsOn,
    startTime: '09:00',
    weekdays: [6],
  })
  await scheduling.schedule(school, {
    ...slot,
    termId: current.id,
    startDate: current.startsOn,
    endDate: current.endsOn,
    startTime: '17:00',
    weekdays: [2],
  })
  const nextCycle = await scheduling.schedule(school, {
    ...slot,
    termId: next.id,
    startDate: next.startsOn,
    endDate: next.endsOn,
    startTime: '09:00',
    weekdays: [6],
  })
  const { enrollment, learner } = await seedEnrolledChild({
    school,
    levelId: linked.level.id,
    swimYearId: swimYear.id,
    termId: current.id,
  })
  const quarter = await Plan.create({
    organisationId: school.organisationId,
    levelId: linked.level.id,
    name: 'Quarter',
    description: null,
    lessonsPerCycle: 10,
    defaultFee: 250_000,
    position: 3,
    isActive: true,
    legacyLevelPublicId: null,
  })
  const givePlan = (termId: number, lessonsAllowed = 10) =>
    EnrollmentPlan.create({
      enrollmentId: enrollment.id,
      termId,
      planId: quarter.id,
      price: 250_000,
      currency: 'GHS',
      lessonsAllowed,
      purchaseItemId: null,
    })

  const lessonsIn = async (termId: number) => {
    const rows = await db
      .from('class_lessons')
      .where('swimming_class_id', saturdays.swimmingClass.id)
      .where('term_id', termId)
      .orderBy('date')
      .select('id')
    return rows.map((row) => Number(row.id))
  }

  return {
    school,
    current,
    next,
    enrollment,
    learner,
    givePlan,
    lessonsIn,
    swimmingClass: saturdays.swimmingClass,
    nextCycleLessons: nextCycle.lessons,
  }
}

async function bookedCount(enrollmentId: number) {
  const rows = await db.from('enrollment_lessons').where('enrollment_id', enrollmentId)
  return rows.length
}

test.group('Plan usage and scheduling past the allowance', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a Quarter child is scheduled on 10 lessons; the 11th is refused', async ({ assert }) => {
    const { school, current, enrollment, givePlan, lessonsIn } = await setup()
    const plan = await givePlan(current.id)
    const lessons = await lessonsIn(current.id)
    const bookings = new LessonBookingService()

    for (const lessonId of lessons.slice(0, 10)) {
      await bookings.book(school, enrollment.id, [lessonId])
    }
    await assert.rejects(
      () => bookings.book(school, enrollment.id, [lessons[10]]),
      'Kofi Mensah has 0 lessons left on this plan for Cycle Two.'
    )
    // Booking a lesson they are already on changes nothing and is not refused.
    assert.equal(await bookings.book(school, enrollment.id, [lessons[0]]), 0)

    const usage = await new PlanUsageService().usage(plan.id)
    assert.deepInclude(usage, { allowed: 10, used: 10, left: 0 })
  })

  test('missed lessons count as used; attended and missed are told apart', async ({ assert }) => {
    const { school, current, enrollment, learner, givePlan, lessonsIn } = await setup()
    const plan = await givePlan(current.id)
    const lessons = await lessonsIn(current.id)
    await new LessonBookingService().book(school, enrollment.id, lessons.slice(0, 4))
    await LessonAttendance.createMany([
      { classLessonId: lessons[0], learnerId: learner.id, status: AttendanceStatus.PRESENT },
      { classLessonId: lessons[1], learnerId: learner.id, status: AttendanceStatus.LATE },
      { classLessonId: lessons[2], learnerId: learner.id, status: AttendanceStatus.ABSENT },
      // A mark on a lesson they are not scheduled on does not count.
      { classLessonId: lessons[5], learnerId: learner.id, status: AttendanceStatus.PRESENT },
    ])

    const usage = await new PlanUsageService().usage(plan.id)
    assert.deepInclude(usage, { allowed: 10, used: 4, attended: 2, missed: 1, left: 6 })
  })

  test("lessons in two cycles each count against their own cycle's plan", async ({ assert }) => {
    const { school, current, next, enrollment, givePlan, lessonsIn } = await setup()
    const currentPlan = await givePlan(current.id, 2)
    const nextPlan = await givePlan(next.id, 3)
    const now = await lessonsIn(current.id)
    const later = await lessonsIn(next.id)
    const bookings = new LessonBookingService()

    await bookings.book(school, enrollment.id, [now[0], now[1], later[0], later[1], later[2]])

    const usages = await new PlanUsageService().usages([currentPlan.id, nextPlan.id])
    assert.deepInclude(usages.get(currentPlan.id), { used: 2, left: 0 })
    assert.deepInclude(usages.get(nextPlan.id), { used: 3, left: 0 })
  })

  test('a lesson in a cycle the child has no plan for is refused', async ({ assert }) => {
    const { school, current, next, enrollment, givePlan, lessonsIn } = await setup()
    await givePlan(current.id)
    const later = await lessonsIn(next.id)

    await assert.rejects(
      () => new LessonBookingService().book(school, enrollment.id, [later[0]]),
      'Kofi Mensah has no plan for Cycle Three. Add one before scheduling their lessons.'
    )
  })

  test('a slot that would go past the plan is refused as a whole, creating nothing', async ({
    assert,
  }) => {
    const { school, current, enrollment, givePlan, swimmingClass } = await setup()
    await givePlan(current.id)
    const bookings = new LessonBookingService()
    const slot = { termId: current.id, weekday: 6, startTime: '09:00' }
    const upcoming = await bookings.slotLessons(swimmingClass, slot)
    assert.isAbove(upcoming.length, 10)

    await assert.rejects(
      () => bookings.bookSlot(school, enrollment.id, swimmingClass, slot),
      `Kofi Mensah has 10 lessons left on this plan for Cycle Two, so these ${upcoming.length} lessons can't be scheduled.`
    )
    assert.equal(await bookedCount(enrollment.id), 0)
  })

  test('a lesson with attendance marked stays on the plan', async ({ assert }) => {
    const { school, current, enrollment, learner, givePlan, lessonsIn } = await setup()
    await givePlan(current.id)
    const [first, second] = await lessonsIn(current.id)
    const bookings = new LessonBookingService()
    await bookings.book(school, enrollment.id, [first, second])
    await LessonAttendance.create({
      classLessonId: first,
      learnerId: learner.id,
      status: AttendanceStatus.ABSENT,
    })

    await assert.rejects(
      () => bookings.unbook(school, enrollment.id, first),
      'Attendance is already marked for this lesson, so it stays on the plan.'
    )
    await bookings.unbook(school, enrollment.id, second)
    assert.equal(await bookedCount(enrollment.id), 1)
  })
})
