import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import ClassLesson from '#models/class_lesson'
import SwimmingClass from '#models/swimming_class'
import SwimYear from '#models/swim_year'
import type Term from '#models/term'
import ClassConsolidationService from '#services/class_consolidation_service'
import ClassScheduleService from '#services/class_schedule_service'
import LessonSlotService from '#services/lesson_slot_service'
import { seedRoles, joinSchool, seedLinkedLevel, seedEnrolledChild } from '#tests/helpers'
import { RoleName } from '#values/role'

async function setup() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: '2026/2027',
    startsOn: DateTime.fromISO('2026-09-01'),
    endsOn: DateTime.fromISO('2027-06-30'),
  })
  const cycles = await swimYear.related('terms').createMany([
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
  const linked = await seedLinkedLevel(school, {
    classNamesByStage: [['Aquatic Survival WTS 003'], ['Improver WTI000']],
    classesCount: 30,
  })

  /** A class filed under one cycle the old way, with lessons on the given dates. */
  const oldStyleClass = async (code: string, term: Term, dates: string[]) => {
    const swimmingClass = await SwimmingClass.create({
      schoolId: school.id,
      termId: term.id,
      levelId: linked.level.id,
      levelStageId: linked.levelStages[0].id,
      curriculumClassId: linked.curriculumClasses[0][0].id,
      name: 'Aquatic Survival WTS 003',
      code,
      durationMinutes: 30,
      maxLessons: 30,
      weekday: 2,
      startTime: '17:00',
      location: null,
    })
    for (const date of dates) {
      await ClassLesson.create({
        swimmingClassId: swimmingClass.id,
        date: DateTime.fromISO(date),
        termId: term.id,
      })
    }
    return swimmingClass
  }

  return { school, cycles, oldStyleClass, ...linked }
}

test.group('Class consolidation and lesson slots', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('the per-cycle copies of a class collapse into the oldest, with every lesson', async ({
    assert,
  }) => {
    const { school, cycles, oldStyleClass, levelStages } = await setup()
    const [one, two, three] = cycles
    const first = await oldStyleClass('CL1', one, ['2026-09-08', '2026-09-15'])
    const second = await oldStyleClass('CL2', two, ['2027-01-12'])
    const third = await oldStyleClass('CL3', three, ['2027-04-13', '2027-04-20'])
    const { enrollment: enrolment } = await seedEnrolledChild({
      school,
      levelId: third.levelId,
      swimYearId: one.swimYearId,
      swimmingClassId: third.id,
    })
    // Another curriculum class on another stage is left alone.
    const other = await SwimmingClass.create({
      schoolId: school.id,
      termId: one.id,
      levelId: first.levelId,
      levelStageId: levelStages[1].id,
      curriculumClassId: first.curriculumClassId + 1,
      name: 'Improver WTI000',
      code: 'CL9',
      durationMinutes: 30,
      maxLessons: 30,
    })

    const dryRun = await new ClassConsolidationService().consolidate({ dryRun: true })
    assert.deepEqual(dryRun.groups[0].foldedClassIds, [second.id, third.id])
    assert.lengthOf(await SwimmingClass.query().whereIn('id', [second.id, third.id]), 2)

    const summary = await new ClassConsolidationService().consolidate()

    assert.deepEqual(
      summary.groups.map((folded) => [
        folded.keptClassId,
        folded.foldedClassIds,
        folded.lessonsMoved,
      ]),
      [[first.id, [second.id, third.id], 3]]
    )
    const remaining = await SwimmingClass.query().orderBy('id')
    assert.deepEqual(
      remaining.map((row) => [row.id, row.termId]),
      [
        [first.id, null],
        [other.id, null],
      ]
    )
    const lessons = await ClassLesson.query().orderBy('date')
    assert.deepEqual(
      lessons.map((lesson) => [lesson.swimmingClassId, lesson.date.toISODate(), lesson.termId]),
      [
        [first.id, '2026-09-08', one.id],
        [first.id, '2026-09-15', one.id],
        [first.id, '2027-01-12', two.id],
        [first.id, '2027-04-13', three.id],
        [first.id, '2027-04-20', three.id],
      ]
    )
    await enrolment.refresh()
    assert.equal(enrolment.swimmingClassId, first.id)
  })

  test('two copies with a lesson on the same date are refused, changing nothing', async ({
    assert,
  }) => {
    const { cycles, oldStyleClass } = await setup()
    const first = await oldStyleClass('CL1', cycles[0], ['2026-09-08'])
    const second = await oldStyleClass('CL2', cycles[0], ['2026-09-08'])

    await assert.rejects(
      () => new ClassConsolidationService().consolidate(),
      /CL2 \(\d+\) and CL1 \(\d+\) both have a lesson on 2026-09-08/
    )
    const classes = await SwimmingClass.query().orderBy('id')
    assert.deepEqual(
      classes.map((row) => [row.id, row.termId]),
      [
        [first.id, cycles[0].id],
        [second.id, cycles[0].id],
      ]
    )
  })

  test('a Saturday 9am slot for Cycle Two creates one lesson per Saturday in the cycle', async ({
    assert,
  }) => {
    const { cycles, oldStyleClass } = await setup()
    const swimmingClass = await oldStyleClass('CL1', cycles[0], [])

    const lessons = await new LessonSlotService().generate(swimmingClass, {
      termId: cycles[1].id,
      weekdays: [6],
      startTime: '09:00',
    })

    // Cycle Two runs Tue 5 Jan – Sat 20 Mar 2027: eleven Saturdays.
    const saturdays: string[] = []
    for (
      let day = DateTime.fromISO('2027-01-09');
      day <= DateTime.fromISO('2027-03-20');
      day = day.plus({ weeks: 1 })
    ) {
      saturdays.push(day.toISODate()!)
    }
    assert.lengthOf(saturdays, 11)
    assert.deepEqual(
      lessons.map((lesson) => [lesson.date.toISODate(), lesson.startTime, lesson.termId]),
      saturdays.map((date) => [date, '09:00', cycles[1].id])
    )
  })

  test('scheduling a curriculum class in two cycles keeps one class', async ({ assert }) => {
    const { school, cycles, level, curriculumClasses } = await setup()
    const scheduling = new ClassScheduleService(new LessonSlotService())
    const slot = {
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
      startTime: '17:00',
      weekdays: [2],
    }

    const first = await scheduling.schedule(school, {
      ...slot,
      termId: cycles[0].id,
      startDate: DateTime.fromISO('2026-09-01'),
      endDate: DateTime.fromISO('2026-09-14'),
    })
    const second = await scheduling.schedule(school, {
      ...slot,
      termId: cycles[1].id,
      startDate: DateTime.fromISO('2027-01-05'),
      endDate: DateTime.fromISO('2027-01-18'),
    })

    assert.equal(second.swimmingClass.id, first.swimmingClass.id)
    assert.isNull(first.swimmingClass.termId)
    const lessons = await ClassLesson.query().orderBy('date')
    assert.deepEqual(
      lessons.map((lesson) => [lesson.date.toISODate(), lesson.termId]),
      [
        ['2026-09-01', cycles[0].id],
        ['2026-09-08', cycles[0].id],
        ['2027-01-05', cycles[1].id],
        ['2027-01-12', cycles[1].id],
      ]
    )
  })
})
