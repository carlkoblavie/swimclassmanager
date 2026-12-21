import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import ClassLesson from '#models/class_lesson'
import SwimmingClass from '#models/swimming_class'
import SwimYear from '#models/swim_year'
import ClassScheduleService from '#services/class_schedule_service'
import ClassSeriesAuthoringService from '#services/class_series_authoring_service'
import LessonSlotService from '#services/lesson_slot_service'
import { BACKFILL_LESSON_SCHEDULE } from '#database/migrations/1795800000022_add_schedule_to_class_lessons'
import { seedRoles, joinSchool, seedLinkedLevel } from '#tests/helpers'
import { RoleName } from '#values/role'

/** A school with a 2026/2027 swim year of three cycles and a Level linked to a curriculum. */
async function setup() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  const membership = await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: '2026/2027',
    startsOn: DateTime.fromISO('2026-09-01'),
    endsOn: DateTime.fromISO('2027-06-30'),
  })
  const [cycleOne, cycleTwo, cycleThree] = await swimYear.related('terms').createMany([
    {
      name: 'Cycle One',
      position: 1,
      startsOn: DateTime.fromISO('2026-09-01'),
      endsOn: DateTime.fromISO('2026-11-30'),
    },
    {
      name: 'Cycle Two',
      position: 2,
      startsOn: DateTime.fromISO('2027-01-05'),
      endsOn: DateTime.fromISO('2027-03-20'),
    },
    {
      name: 'Cycle Three',
      position: 3,
      startsOn: DateTime.fromISO('2027-04-10'),
      endsOn: DateTime.fromISO('2027-06-30'),
    },
  ])
  const linked = await seedLinkedLevel(school, { classesCount: 30 })
  return { manager, membership, school, cycleOne, cycleTwo, cycleThree, ...linked }
}

test.group('Lesson cycle, time and place', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('the backfill gives each lesson the cycle its date falls in, and its class time and place', async ({
    assert,
  }) => {
    const { school, level, levelStages, curriculumClasses, cycleOne, cycleTwo } = await setup()
    // A class filed under Cycle One whose lessons run into Cycle Two.
    const swimmingClass = await SwimmingClass.create({
      schoolId: school.id,
      termId: cycleOne.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      curriculumClassId: curriculumClasses[0][0].id,
      name: 'Water Confidence WTS001',
      code: 'CL1',
      durationMinutes: 30,
      maxLessons: 30,
      weekday: 2,
      startTime: '17:00',
      location: 'Main pool',
    })
    const inCycleTwo = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.fromISO('2027-01-12'),
    })
    const ownTime = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.fromISO('2026-09-08'),
      startTime: '09:30',
    })
    // Between cycles: no term covers it, so it keeps its class's cycle.
    const between = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.fromISO('2026-12-15'),
    })

    // As before the migration: no lesson has a cycle, time or place of its own.
    await db
      .from('class_lessons')
      .whereIn('id', [inCycleTwo.id, between.id])
      .update({ term_id: null, location: null })
    await db.from('class_lessons').where('id', ownTime.id).update({ term_id: null })

    await db.rawQuery(BACKFILL_LESSON_SCHEDULE)

    await inCycleTwo.refresh()
    await ownTime.refresh()
    await between.refresh()
    assert.equal(inCycleTwo.termId, cycleTwo.id)
    assert.equal(inCycleTwo.startTime, '17:00')
    assert.equal(inCycleTwo.location, 'Main pool')
    assert.equal(ownTime.termId, cycleOne.id)
    assert.equal(ownTime.startTime, '09:30')
    assert.equal(between.termId, cycleOne.id)
  })

  test('scheduled lessons store their cycle, start time and place', async ({ assert }) => {
    const { school, level, curriculumClasses, cycleTwo } = await setup()

    const { lessons } = await new ClassScheduleService(new LessonSlotService()).schedule(school, {
      termId: cycleTwo.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
      startDate: DateTime.fromISO('2027-01-04'),
      endDate: DateTime.fromISO('2027-01-17'),
      startTime: '09:00',
      weekdays: [6],
      location: 'Teaching pool',
    })

    assert.deepEqual(
      lessons.map((lesson) => [
        lesson.date.toISODate(),
        lesson.termId,
        lesson.startTime,
        lesson.location,
      ]),
      [
        ['2027-01-09', cycleTwo.id, '09:00', 'Teaching pool'],
        ['2027-01-16', cycleTwo.id, '09:00', 'Teaching pool'],
      ]
    )
  })

  test("a lesson's place and coach can be changed; a coach must belong to the school", async ({
    assert,
  }) => {
    const { membership, school, level, curriculumClasses, cycleTwo } = await setup()
    const service = new ClassSeriesAuthoringService()
    const { lessons } = await new ClassScheduleService(new LessonSlotService()).schedule(school, {
      termId: cycleTwo.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
      startDate: DateTime.fromISO('2027-01-09'),
      endDate: DateTime.fromISO('2027-01-09'),
      startTime: '09:00',
      weekdays: [6],
    })

    await service.updateLessonPlan(lessons[0], {
      location: 'Outdoor pool',
      coachMembershipId: membership.id,
    })
    await lessons[0].refresh()
    assert.equal(lessons[0].location, 'Outdoor pool')
    assert.equal(lessons[0].coachMembershipId, membership.id)

    const otherUser = await UserFactory.apply('completed').create()
    const otherSchool = await SchoolFactory.merge({ createdByUserId: otherUser.id }).create()
    const outsider = await joinSchool(otherUser, otherSchool, RoleName.ADMINISTRATOR)
    await assert.rejects(
      () => service.updateLessonPlan(lessons[0], { coachMembershipId: outsider.id }),
      'Choose a coach from this school.'
    )
  })
})
