import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import Role from '#models/role'
import StageInstructor from '#models/stage_instructor'
import {
  seedRoles,
  joinSchool,
  seedLinkedLevel,
  seedSwimYear,
  sendPageRequest,
} from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

test.group('Programs page scheduling', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('each stage lists its curriculum classes with Schedule lessons', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    await seedLinkedLevel(school)
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Starter/ }).click()

    await page.assertVisible(page.getByText('Water Confidence WTS001', { exact: true }))
    await page.assertVisible(page.getByText('Body Position WTS002', { exact: true }))
    await page.assertNotExists(page.getByText('Improver WTI000', { exact: true }))
    await page.assertElementsCount(page.getByRole('button', { name: 'Schedule lessons' }), 2)
  })

  test('scheduling from a stage row creates lessons', async ({ visit, route, browserContext }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    await seedLinkedLevel(school)
    await browserContext.loginAs(manager)
    // Next week, Monday to Sunday: always inside the seeded term.
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Starter/ }).click()
    await page.getByRole('button', { name: 'Schedule lessons' }).first().click()
    await page.getByLabel('Start date').fill(monday.toISODate()!)
    await page.getByLabel('End date').fill(monday.plus({ days: 6 }).toISODate()!)
    await page.getByRole('checkbox', { name: 'Mon', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Wed', exact: true }).check()
    await page.getByLabel('Start time').fill('17:00')
    await page.getByLabel('Location').fill('Main pool')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.assertVisible(page.getByText('2 lessons generated.'))
    await page.assertVisible(page.getByText(/2 lessons ·/))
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

    const page = await visit(route('programs.index'))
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
    await page.getByRole('button', { name: /Starter/ }).click()
    await page.assertVisible(page.getByText(/2 lessons ·/))

    await page.getByLabel('Term', { exact: true }).first().click()
    await page.getByRole('option', { name: 'Term 2' }).click()

    await page.assertNotExists(page.getByText(/2 lessons ·/))
    await page.assertElementsCount(page.getByText('No lessons yet'), 2)
    // The Level's lesson cap spans every term: the header keeps term 1's lessons.
    await page.assertVisible(page.getByText(/2 of 10 lessons generated/))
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

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Water Discovery/ }).click()

    await page.assertVisible(page.getByText('Link a curriculum to schedule classes'))
    await page.assertNotExists(page.getByRole('button', { name: 'Schedule lessons' }))
  })

  test('non-lead teachers see classes without Schedule lessons')
    .with([
      { role: ClassInstructorRole.SUPPORTING, buttons: 0 },
      { role: ClassInstructorRole.LEAD, buttons: 2 },
    ])
    .run(async ({ visit, route, browserContext }, { role, buttons }) => {
      const owner = await UserFactory.apply('completed').create()
      const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
      const teacher = await UserFactory.apply('completed').create()
      const membership = await joinSchool(teacher, school, RoleName.TEACHER)
      // Programs needs program.manage: a teacher reaches it only when also a head coach.
      const headCoach = await Role.findByOrFail('name', RoleName.HEAD_COACH)
      await membership.related('roles').attach([headCoach.id])
      await seedSwimYear(school)
      const { levelStages } = await seedLinkedLevel(school)
      await StageInstructor.create({
        schoolId: school.id,
        levelStageId: levelStages[0].id,
        membershipId: membership.id,
        invitationId: null,
        role,
      })
      await browserContext.loginAs(teacher)

      const page = await visit(route('programs.index'))
      await page.getByRole('button', { name: /Starter/ }).click()

      await page.assertVisible(page.getByText('Water Confidence WTS001', { exact: true }))
      await page.assertElementsCount(
        page.getByRole('button', { name: 'Schedule lessons' }),
        buttons
      )
    })
})
