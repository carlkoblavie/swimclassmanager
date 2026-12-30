import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { DateTime } from 'luxon'
import type { Page } from 'playwright'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import ClassLesson from '#models/class_lesson'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import {
  seedRoles,
  joinSchool,
  seedLinkedLevel,
  seedSwimYear,
  sendPageRequest,
} from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  const { term } = await seedSwimYear(school)
  return { user, school, term }
}

// Next week, Monday to Sunday: always inside the seeded term.
function nextWeek() {
  const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
  return { startDate: monday.toISODate()!, endDate: monday.plus({ days: 6 }).toISODate()! }
}

function schedule(page: Page, body: Record<string, unknown>) {
  return sendPageRequest(page, 'POST', urlFor('lessons.store'), {
    ...nextWeek(),
    weekdays: [1, 3],
    startTime: '17:00',
    ...body,
  })
}

// Don't follow the redirect, so the flash survives for the next page visit.
function scheduleKeepingFlash(page: Page, body: Record<string, unknown>) {
  return page.evaluate(
    async (request) => {
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      const response = await fetch(request.url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: JSON.stringify(request.body),
      })
      return response.type === 'opaqueredirect'
    },
    {
      url: urlFor('lessons.store'),
      body: { ...nextWeek(), weekdays: [1, 3], startTime: '17:00', ...body },
    }
  )
}

test.group('Scheduling curriculum class lessons', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('scheduling creates the class instance and its lessons', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { level, curriculumClasses, levelStages } = await seedLinkedLevel(school, {
      classesCount: 30,
    })
    const curriculumClass = curriculumClasses[0][0]
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClass.id,
      location: 'Main pool',
    })

    const classes = await SwimmingClass.all()
    assert.lengthOf(classes, 1)
    const [instance] = classes
    assert.equal(instance.schoolId, school.id)
    assert.equal(instance.curriculumClassId, curriculumClass.id)
    // The class belongs to no cycle; its lessons carry it.
    assert.isNull(instance.termId)
    assert.equal(instance.levelId, level.id)
    assert.equal(instance.levelStageId, levelStages[0].id)
    assert.equal(instance.name, curriculumClass.name)
    assert.equal(instance.durationMinutes, curriculumClass.durationMinutes)
    assert.equal(instance.maxLessons, 30)
    assert.equal(instance.location, 'Main pool')
    assert.equal(instance.startTime, '17:00')
    const lessons = await ClassLesson.query().where('swimmingClassId', instance.id)
    assert.deepEqual(
      lessons.map((lesson) => lesson.termId),
      [term.id, term.id]
    )
  })

  test('scheduling again reuses the instance and skips existing dates', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { level, curriculumClasses } = await seedLinkedLevel(school)
    const body = {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
    }
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    await schedule(page, { ...body, location: 'Main pool' })
    // Monday again plus Friday: only Friday is new. A blank location keeps the old one.
    await schedule(page, { ...body, weekdays: [1, 5], location: null })

    const classes = await SwimmingClass.all()
    assert.lengthOf(classes, 1)
    assert.equal(classes[0].location, 'Main pool')
    const lessons = await ClassLesson.query()
      .where('swimmingClassId', classes[0].id)
      .orderBy('date')
    assert.deepEqual(
      lessons.map((lesson) => lesson.date.weekday),
      [1, 3, 5]
    )
  })

  test('the same curriculum class in two Levels gets two instances', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const full = await seedLinkedLevel(school)
    const half = await seedLinkedLevel(school)
    const curriculumClass = full.curriculumClasses[0][0]
    assert.equal(half.curriculumClasses[0][0].id, curriculumClass.id)
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    await schedule(page, {
      termId: term.id,
      levelId: full.level.id,
      curriculumClassId: curriculumClass.id,
    })
    await schedule(page, {
      termId: term.id,
      levelId: half.level.id,
      curriculumClassId: curriculumClass.id,
      weekdays: [2],
    })

    const classes = await SwimmingClass.query().orderBy('id')
    assert.deepEqual(
      classes.map((swimmingClass) => [swimmingClass.levelId, swimmingClass.levelStageId]),
      [
        [full.level.id, full.levelStages[0].id],
        [half.level.id, half.levelStages[0].id],
      ]
    )
    assert.notEqual(classes[0].code, classes[1].code)
    assert.lengthOf(await ClassLesson.query().where('swimmingClassId', classes[0].id), 2)
    assert.lengthOf(await ClassLesson.query().where('swimmingClassId', classes[1].id), 1)
  })

  test('dates outside the term are refused and nothing is created', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { level, curriculumClasses } = await seedLinkedLevel(school)
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    const after = term.endsOn.plus({ weeks: 1 })
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
      startDate: after.toISODate(),
      endDate: after.plus({ days: 6 }).toISODate(),
    })

    assert.lengthOf(await SwimmingClass.all(), 0)
    assert.lengthOf(await ClassLesson.all(), 0)

    // The same request inside the term goes through.
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
    })
    assert.lengthOf(await SwimmingClass.all(), 1)
  })

  test("a curriculum class outside the Level's covered stages is refused", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    // The Level covers stage 1 only; the class sits in stage 2.
    const { level, curriculumClasses } = await seedLinkedLevel(school, { stageCount: 1 })
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[1][0].id,
    })

    assert.lengthOf(await SwimmingClass.all(), 0)
    assert.lengthOf(await ClassLesson.all(), 0)

    // A stage 1 class goes through.
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
    })
    assert.lengthOf(await SwimmingClass.all(), 1)
  })

  test('an instructor who is not the stage lead cannot schedule', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school, term } = await administrator()
    const { level, curriculumClasses, levelStages } = await seedLinkedLevel(school)
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.SUPPORTING,
    })
    await browserContext.loginAs(teacher)

    const page = await visit(route('lessons.index'))
    assert.isTrue(
      await scheduleKeepingFlash(page, {
        termId: term.id,
        levelId: level.id,
        curriculumClassId: curriculumClasses[0][0].id,
      })
    )

    await page.goto(route('lessons.index'))
    await page.assertTextContains(
      page.locator('[data-sonner-toast]'),
      'Only the lead instructor for this stage can generate its lessons.'
    )
    assert.lengthOf(await SwimmingClass.all(), 0)
    assert.lengthOf(await ClassLesson.all(), 0)
  })

  test('the Level lesson cap still applies', async ({ assert, visit, route, browserContext }) => {
    const { user, school, term } = await administrator()
    const { level, curriculumClasses } = await seedLinkedLevel(school, {
      classesCount: 1,
      lessonsCount: 30,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
    })

    assert.lengthOf(await SwimmingClass.all(), 0)
    assert.lengthOf(await ClassLesson.all(), 0)

    // One date fits the cap.
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
      weekdays: [1],
    })
    assert.lengthOf(await ClassLesson.all(), 1)
  })

  test("a curriculum class's number of lessons caps its lessons, and is required", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { level, curriculumClasses } = await seedLinkedLevel(school, {
      classesCount: 30,
      lessonsCount: 1,
    })
    const [capped, unset] = curriculumClasses[0]
    unset.lessonsCount = null
    await unset.save()
    await browserContext.loginAs(user)
    const page = await visit(route('lessons.index'))

    // Two dates are more than the class's one lesson, though the Level allows 30.
    await schedule(page, { termId: term.id, levelId: level.id, curriculumClassId: capped.id })
    assert.lengthOf(await ClassLesson.all(), 0)
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: capped.id,
      weekdays: [1],
    })
    assert.lengthOf(await ClassLesson.all(), 1)

    // A class without a number of lessons generates nothing.
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: unset.id,
      weekdays: [1],
    })
    assert.lengthOf(await SwimmingClass.query().where('curriculumClassId', unset.id), 0)
  })

  test("each schedule refreshes the class's cap from its curriculum class", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { level, curriculumClasses } = await seedLinkedLevel(school, { classesCount: 2 })
    const body = {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
    }
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    await schedule(page, body)
    level.classesCount = 4
    await level.save()
    curriculumClasses[0][0].lessonsCount = 4
    await curriculumClasses[0][0].save()
    const monday = DateTime.now().plus({ weeks: 2 }).startOf('week')
    await schedule(page, {
      ...body,
      startDate: monday.toISODate(),
      endDate: monday.plus({ days: 6 }).toISODate(),
    })

    const [instance] = await SwimmingClass.all()
    assert.equal(instance.maxLessons, 4)
    assert.lengthOf(await ClassLesson.all(), 4)
  })

  test('a draft program is refused and nothing is created', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { program, level, curriculumClasses } = await seedLinkedLevel(school)
    program.activatedAt = null
    await program.save()
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    assert.isTrue(
      await scheduleKeepingFlash(page, {
        termId: term.id,
        levelId: level.id,
        curriculumClassId: curriculumClasses[0][0].id,
      })
    )

    await page.goto(route('lessons.index'))
    await page.assertTextContains(
      page.locator('[data-sonner-toast]'),
      'This program is not yet active.'
    )
    assert.lengthOf(await SwimmingClass.all(), 0)
    assert.lengthOf(await ClassLesson.all(), 0)
  })

  test('an unlinked Level is refused and nothing is created', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school, term } = await administrator()
    const { curriculumClasses } = await seedLinkedLevel(school)
    const program = await ProgramFactory.merge({ organisationId: school.organisationId }).create()
    const unlinked = await LevelFactory.merge({ programId: program.id }).create()
    await browserContext.loginAs(user)

    const page = await visit(route('lessons.index'))
    assert.isTrue(
      await scheduleKeepingFlash(page, {
        termId: term.id,
        levelId: unlinked.id,
        curriculumClassId: curriculumClasses[0][0].id,
      })
    )

    await page.goto(route('lessons.index'))
    await page.assertTextContains(
      page.locator('[data-sonner-toast]'),
      'Link a curriculum to schedule classes'
    )
    assert.lengthOf(await SwimmingClass.all(), 0)
    assert.lengthOf(await ClassLesson.all(), 0)
  })

  test('the lead instructor of the Level stage can schedule', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school, term } = await administrator()
    const { level, curriculumClasses, levelStages } = await seedLinkedLevel(school)
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })
    await browserContext.loginAs(teacher)

    const page = await visit(route('lessons.index'))
    await schedule(page, {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
    })

    const classes = await SwimmingClass.all()
    assert.lengthOf(classes, 1)
    assert.equal(classes[0].levelStageId, levelStages[0].id)
    assert.lengthOf(await ClassLesson.all(), 2)
  })

  test('administrators schedule lessons from the Classes page; teachers do not see it', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { level, curriculumClasses } = await seedLinkedLevel(school, { classesCount: 30 })
    const bodyPosition = curriculumClasses[0][1]
    await browserContext.loginAs(user)

    const page = await visit(route('swimming_classes.index'))
    await page.getByRole('button', { name: 'Schedule lessons' }).click()
    await page.getByRole('combobox', { name: 'Class', exact: true }).click()
    await page
      .getByRole('listbox', { name: 'Class' })
      .getByRole('option', { name: 'Body Position WTS002' })
      .click()
    const { startDate, endDate } = nextWeek()
    await page.getByLabel('Start date').fill(startDate)
    await page.getByLabel('End date').fill(endDate)
    await page.getByRole('checkbox', { name: 'Mon' }).check()
    await page.getByRole('checkbox', { name: 'Wed' }).check()
    await page.getByRole('button', { name: 'Save' }).click()
    await page.assertExists(page.getByText('2 lessons generated.'))

    const [instance] = await SwimmingClass.all()
    assert.equal(instance.levelId, level.id)
    assert.equal(instance.curriculumClassId, bodyPosition.id)
    const lessons = await ClassLesson.query().where('swimmingClassId', instance.id).orderBy('date')
    assert.deepEqual(
      lessons.map((lesson) => lesson.date.toISODate()),
      [startDate, DateTime.fromISO(startDate).plus({ days: 2 }).toISODate()]
    )

    const teacher = await UserFactory.apply('completed').create()
    await joinSchool(teacher, school, RoleName.TEACHER)
    await browserContext.clearCookies()
    await browserContext.loginAs(teacher)
    const teacherPage = await visit(route('swimming_classes.index'))
    // Wait for the page to render before checking the button is absent.
    await teacherPage.assertVisible(teacherPage.getByRole('heading', { name: 'Classes' }))
    await teacherPage.assertNotExists(teacherPage.getByRole('button', { name: 'Schedule lessons' }))
  })

  test('the Classes page offers no ended cycle to schedule in', async ({
    visit,
    route,
    browserContext,
  }) => {
    // The swim year is still running, but its only cycle ended yesterday.
    const { user, school, term } = await administrator()
    term.endsOn = DateTime.now().minus({ days: 1 }).startOf('day')
    await term.save()
    await seedLinkedLevel(school)
    await browserContext.loginAs(user)

    const page = await visit(route('swimming_classes.index'))
    await page.getByRole('button', { name: 'Schedule lessons' }).click()
    await page.assertVisible(page.getByText(/no current or upcoming cycle/))
    await page.assertNotExists(page.getByRole('combobox', { name: 'Class', exact: true }))
  })
})
