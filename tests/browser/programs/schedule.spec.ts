import { test } from '@japa/runner'
import type { Page } from 'playwright'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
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

/** The Programs page's right pane (the tree sits beside it). */
function detailsPane(page: Page) {
  return page.getByRole('region', { name: 'Details', exact: true })
}

test.group('Programs page scheduling', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('each stage lists its curriculum classes; a class opens with Schedule lessons', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
    await browserContext.loginAs(manager)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, stageId: levelStages[0].id } })
    )
    const pane = detailsPane(page)

    await page.assertVisible(pane.getByText('Water Confidence WTS001', { exact: true }))
    await page.assertVisible(pane.getByText('Body Position WTS002', { exact: true }))
    await page.assertNotExists(pane.getByText('Improver WTI000', { exact: true }).first())
    // The stage lists its classes as cards; scheduling lives on each class.
    await page.assertNotExists(page.getByRole('button', { name: 'Schedule lessons' }))
    await pane.getByRole('link', { name: /Water Confidence WTS001/ }).click()
    await page.assertQueryString({ classId: String(curriculumClasses[0][0].id) })
    await page.assertElementsCount(page.getByRole('button', { name: 'Schedule lessons' }), 1)
  })

  test('scheduling from a stage row creates lessons', async ({ visit, route, browserContext }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { level, curriculumClasses } = await seedLinkedLevel(school)
    await browserContext.loginAs(manager)
    // Next week, Monday to Sunday: always inside the seeded term.
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')

    const page = await visit(
      route(
        'programs.index',
        {},
        { qs: { levelId: level.id, classId: curriculumClasses[0][0].id } }
      )
    )
    await page.getByRole('button', { name: 'Schedule lessons' }).first().click()
    await page.getByLabel('Start date').fill(monday.toISODate()!)
    await page.getByLabel('End date').fill(monday.plus({ days: 6 }).toISODate()!)
    await page.getByRole('checkbox', { name: 'Mon', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Wed', exact: true }).check()
    await page.getByLabel('Start time').fill('17:00')
    await page.getByLabel('Location').fill('Main pool')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.assertVisible(page.getByText('2 lessons generated.'))
    await page.assertVisible(detailsPane(page).getByText(/2 lessons ·/))
  })

  test('the schedule form starts today (or at a later term start) and counts the lessons', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { swimYear, term } = await seedSwimYear(school)
    const termTwoStart = DateTime.now().plus({ months: 6 }).startOf('month')
    await swimYear.related('terms').create({
      name: 'Term 2',
      position: 2,
      startsOn: termTwoStart,
      endsOn: DateTime.now().plus({ months: 8 }).endOf('month'),
    })
    const { level, curriculumClasses } = await seedLinkedLevel(school)
    await browserContext.loginAs(manager)
    const today = DateTime.now().toISODate()!
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')

    const page = await visit(
      route(
        'programs.index',
        {},
        { qs: { levelId: level.id, classId: curriculumClasses[0][0].id } }
      )
    )
    await page.getByRole('button', { name: 'Schedule lessons' }).first().click()

    // The running term started last month: the form starts today, not in the past.
    assert.isTrue(term.startsOn.toISODate()! < today)
    const start = page.getByLabel('Start date')
    assert.equal(await start.inputValue(), today)
    assert.equal(await start.getAttribute('min'), today)

    await page.assertVisible(page.getByText('Creates 0 lessons'))
    await start.fill(monday.toISODate()!)
    await page.getByLabel('End date').fill(monday.plus({ days: 13 }).toISODate()!)
    await page.getByRole('checkbox', { name: 'Mon', exact: true }).check()
    await page.assertVisible(page.getByText('Creates 2 lessons'))
    await page.getByRole('checkbox', { name: 'Wed', exact: true }).check()
    await page.assertVisible(page.getByText('Creates 4 lessons'))

    // A term that starts later: the open form restarts on that term's first day.
    await page.getByLabel('Term', { exact: true }).first().click()
    await page.getByRole('option', { name: 'Term 2' }).click()
    await page.assertVisible(page.getByText(/^Term 2 ·/))
    assert.equal(await page.getByLabel('Start date').inputValue(), termTwoStart.toISODate())
  })

  test('the term picker shows only that term’s lessons', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { swimYear, term } = await seedSwimYear(school)
    await swimYear.related('terms').create({
      name: 'Term 2',
      position: 2,
      startsOn: DateTime.now().plus({ months: 6 }).startOf('month'),
      endsOn: DateTime.now().plus({ months: 8 }).endOf('month'),
    })
    const { level, curriculumClasses } = await seedLinkedLevel(school)
    await browserContext.loginAs(manager)
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, termId: term.id } })
    )
    await sendPageRequest(page, 'POST', urlFor('lessons.store'), {
      termId: term.id,
      levelId: level.id,
      curriculumClassId: curriculumClasses[0][0].id,
      startDate: monday.toISODate(),
      endDate: monday.plus({ days: 6 }).toISODate(),
      weekdays: [1, 3],
      startTime: '17:00',
    })

    await page.reload()
    const pane = detailsPane(page)
    // The Level's class cards show the term's lessons; the header counts them against the
    // Level's per-term lesson cap.
    await page.assertVisible(pane.getByText('2 lessons this term'))
    await page.assertVisible(pane.getByText(/2 of 10 lessons generated/))

    await page.getByLabel('Term', { exact: true }).first().click()
    await page.getByRole('option', { name: 'Term 2' }).click()

    await page.assertNotExists(pane.getByText('2 lessons this term'))
    await page.assertElementsCount(pane.getByText('No lessons this term'), 3)
    await page.assertVisible(pane.getByText(/0 of 10 lessons generated/))
  })

  test('an unlinked Level shows "Link a curriculum to schedule classes"', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const program = await ProgramFactory.merge({ organisationId: school.organisationId }).create()
    const level = await Level.create({
      code: 'P91L901',
      programId: program.id,
      name: 'Beginners',
      ageGroup: '4-7',
      description: 'Intro level.',
      defaultFee: 5000,
      capacity: 8,
    })
    await LevelStage.create({
      code: 'L91ST901',
      levelId: level.id,
      name: 'Water Discovery',
      position: 1,
      classesCount: 10,
      description: null,
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index', {}, { qs: { levelId: level.id } }))
    await page.assertVisible(page.getByText('Link a curriculum to schedule classes'))
    await page.assertNotExists(page.getByRole('button', { name: 'Schedule lessons' }))
  })

  test('a lead teacher schedules lessons on the stage they lead, not on others', async ({
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    await seedSwimYear(school)
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })
    await browserContext.loginAs(teacher)
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')

    const improver = await visit(
      route(
        'programs.index',
        {},
        { qs: { levelId: level.id, classId: curriculumClasses[1][0].id } }
      )
    )
    await improver.assertVisible(
      detailsPane(improver).getByText('Improver WTI000', { exact: true }).first()
    )
    await improver.assertNotExists(improver.getByRole('button', { name: 'Schedule lessons' }))

    const page = await visit(
      route(
        'programs.index',
        {},
        { qs: { levelId: level.id, classId: curriculumClasses[0][0].id } }
      )
    )
    await page.assertVisible(
      detailsPane(page).getByText('Water Confidence WTS001', { exact: true }).first()
    )
    await page.assertElementsCount(page.getByRole('button', { name: 'Schedule lessons' }), 1)

    await page.getByRole('button', { name: 'Schedule lessons' }).first().click()
    await page.getByLabel('Start date').fill(monday.toISODate()!)
    await page.getByLabel('End date').fill(monday.plus({ days: 6 }).toISODate()!)
    await page.getByRole('checkbox', { name: 'Mon', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Wed', exact: true }).check()
    await page.getByLabel('Start time').fill('17:00')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.assertVisible(page.getByText('2 lessons generated.'))
    await page.assertVisible(detailsPane(page).getByText(/2 lessons ·/))
  })

  test('a supporting teacher sees classes read-only: no Schedule lessons, no edit controls', async ({
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    await seedSwimYear(school)
    const { program, level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.SUPPORTING,
    })
    await browserContext.loginAs(teacher)

    const page = await visit(
      route(
        'programs.index',
        {},
        { qs: { levelId: level.id, classId: curriculumClasses[0][0].id } }
      )
    )

    await page.assertVisible(
      detailsPane(page).getByText('Water Confidence WTS001', { exact: true }).first()
    )
    await page.assertNotExists(page.getByRole('button', { name: 'Schedule lessons' }))
    await page.assertNotExists(page.getByRole('link', { name: 'Create program' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Edit' }))
    await page.assertNotExists(page.getByRole('button', { name: `Remove ${program.name}` }))
    await page.assertNotExists(page.getByRole('button', { name: 'Manage' }))
    // Program and Level names open them in the tree (read-only), never their edit pages.
    await page.assertNotExists(
      page.locator(`a[href^="${route('programs.edit', { id: program.id })}"]`)
    )
    await page.assertNotExists(page.locator('a[href^="/levels/"]'))
  })

  // programs.show now opens the program in the tree, read-only (see tree_panes.spec.ts).
  test('a teacher cannot open a program editing page ({routeName})')
    .with([{ routeName: 'programs.edit' as const }])
    .run(async ({ assert, visit, route, browserContext }, { routeName }) => {
      const owner = await UserFactory.apply('completed').create()
      const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
      const teacher = await UserFactory.apply('completed').create()
      await joinSchool(teacher, school, RoleName.TEACHER)
      const { program } = await seedLinkedLevel(school)
      await browserContext.loginAs(teacher)

      // The read-only index opens; the program's own pages stay program.manage only.
      const page = await visit(route('programs.index'))
      const response = await page.goto(
        new URL(route(routeName, { id: program.id }), page.url()).href
      )

      assert.equal(response?.status(), 403)
      await page.assertNotExists('text=Edit program')
    })

  test('only program managers receive the member list ({roleName})')
    .with([
      { roleName: RoleName.TEACHER, receivesEmails: false },
      { roleName: RoleName.ADMINISTRATOR, receivesEmails: true },
    ])
    .run(async ({ assert, visit, route, browserContext }, { roleName, receivesEmails }) => {
      const owner = await UserFactory.apply('completed').create()
      const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
      const viewer = await UserFactory.apply('completed').create()
      await joinSchool(viewer, school, roleName)
      const colleague = await UserFactory.apply('completed')
        .merge({ email: 'colleague.teacher@example.com' })
        .create()
      await joinSchool(colleague, school, RoleName.TEACHER)
      await seedSwimYear(school)
      const { level, levelStages } = await seedLinkedLevel(school)
      await browserContext.loginAs(viewer)

      const page = await visit(
        route('programs.index', {}, { qs: { levelId: level.id, stageId: levelStages[0].id } })
      )
      await page.assertVisible(page.getByRole('region', { name: 'Starter' }))

      // Level settings pick the instructors, so only program managers get the members.
      if (receivesEmails) {
        assert.include(await page.content(), 'colleague.teacher@example.com')
      } else {
        assert.notInclude(await page.content(), 'colleague.teacher@example.com')
      }
    })

  test('instructors see lessons only for stages they staff ({roleName})')
    .with([
      { roleName: RoleName.TEACHER, seesLessons: false },
      { roleName: RoleName.ADMINISTRATOR, seesLessons: true },
    ])
    .run(async ({ visit, route, browserContext }, { roleName, seesLessons }) => {
      const owner = await UserFactory.apply('completed').create()
      const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
      const viewer = await UserFactory.apply('completed').create()
      const membership = await joinSchool(viewer, school, roleName)
      const { term } = await seedSwimYear(school)
      const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
      // The viewer staffs stage 1 only; stage 2 has a scheduled class with lessons.
      await StageInstructor.create({
        schoolId: school.id,
        levelStageId: levelStages[0].id,
        membershipId: membership.id,
        invitationId: null,
        role: ClassInstructorRole.SUPPORTING,
      })
      const improver = await SwimmingClass.create({
        schoolId: school.id,
        levelId: level.id,
        levelStageId: levelStages[1].id,
        termId: term.id,
        curriculumClassId: curriculumClasses[1][0].id,
        code: 'ST91CL01',
        name: 'Improver WTI000',
        durationMinutes: 30,
        location: null,
      })
      const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
      await ClassLesson.createMany([
        { swimmingClassId: improver.id, date: monday },
        { swimmingClassId: improver.id, date: monday.plus({ days: 2 }) },
      ])
      await browserContext.loginAs(viewer)

      const page = await visit(
        route(
          'programs.index',
          {},
          { qs: { levelId: level.id, classId: curriculumClasses[1][0].id } }
        )
      )
      const pane = detailsPane(page)
      await page.assertVisible(pane.getByText('Improver WTI000', { exact: true }).first())

      if (seesLessons) {
        await page.assertVisible(pane.getByText(/2 lessons ·/))
      } else {
        await page.assertNotExists(pane.getByText(/2 lessons ·/))
        // The class page's rule: the class shows, its lessons are withheld.
        await page.assertVisible(pane.getByText('No lessons planned yet.'))
      }
    })
})
