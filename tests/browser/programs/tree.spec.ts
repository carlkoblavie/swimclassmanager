import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

const LONG_CLASS_NAME =
  'Water Confidence and Safe Entries for Nervous Beginners Who Are New to Deep Water WTS001'

test.group('Programs tree', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('programs page shows the tree with programs, levels, stages and classes', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { term } = await seedSwimYear(school)
    const { program, level } = await seedLinkedLevel(school)
    await program.merge({ name: 'Learn to Swim' }).save()
    await level.merge({ name: 'Level One' }).save()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })

    const programLink = tree.getByRole('link', { name: 'Learn to Swim' })
    await page.assertVisible(programLink)
    // Tree links keep to the Programs page: the selection lives in the query string.
    assert.equal(
      await programLink.getAttribute('href'),
      `/programs?termId=${term.id}&programId=${program.id}`
    )

    await tree.getByRole('button', { name: 'Expand Learn to Swim' }).click()
    const levelLink = tree.getByRole('link', { name: 'Level One' })
    await page.assertVisible(levelLink)
    assert.equal(
      await levelLink.getAttribute('href'),
      `/programs?termId=${term.id}&levelId=${level.id}`
    )

    await tree.getByRole('button', { name: 'Expand Level One' }).click()
    await page.assertVisible(tree.getByText('Starter', { exact: true }))
    await page.assertVisible(tree.getByText('Improver', { exact: true }))

    await tree.getByRole('button', { name: 'Expand Starter' }).click()
    await page.assertVisible(tree.getByText('Water Confidence WTS001', { exact: true }))
    await page.assertVisible(tree.getByText('Body Position WTS002', { exact: true }))
    // Improver's class stays hidden until its stage is opened.
    await page.assertNotExists(tree.getByText('Improver WTI000', { exact: true }))
  })

  test('the selected path is expanded and the rest collapsed', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const first = await seedLinkedLevel(school)
    await first.program.merge({ name: 'Alpha Program' }).save()
    await first.level.merge({ name: 'Alpha Level' }).save()
    const second = await seedLinkedLevel(school)
    await second.program.merge({ name: 'Beta Program' }).save()
    await second.level.merge({ name: 'Beta Level' }).save()
    await browserContext.loginAs(manager)

    // Nothing is selected on the landing page: every program starts collapsed.
    const page = await visit(route('programs.index'))
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
    await page.assertVisible(tree.getByRole('link', { name: 'Alpha Program' }))
    await page.assertVisible(tree.getByRole('link', { name: 'Beta Program' }))
    await page.assertNotExists(tree.getByRole('link', { name: 'Alpha Level' }))
    await page.assertNotExists(tree.getByRole('link', { name: 'Beta Level' }))

    // Opening one branch leaves the others collapsed.
    await tree.getByRole('button', { name: 'Expand Alpha Program' }).click()
    await tree.getByRole('button', { name: 'Expand Alpha Level' }).click()
    await page.assertVisible(tree.getByRole('link', { name: 'Alpha Level' }))
    await page.assertNotExists(tree.getByRole('link', { name: 'Beta Level' }))
    await page.assertElementsCount(tree.getByText('Starter', { exact: true }), 1)

    await tree.getByRole('button', { name: 'Collapse Alpha Program' }).click()
    await page.assertNotExists(tree.getByRole('link', { name: 'Alpha Level' }))
  })

  test('long class names are truncated with the full name on hover', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { program, level } = await seedLinkedLevel(school, {
      stageNames: ['Starter'],
      classNamesByStage: [[LONG_CLASS_NAME]],
    })
    await program.merge({ name: 'Learn to Swim' }).save()
    await level.merge({ name: 'Level One' }).save()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
    await tree.getByRole('button', { name: 'Expand Learn to Swim' }).click()
    await tree.getByRole('button', { name: 'Expand Level One' }).click()
    await tree.getByRole('button', { name: 'Expand Starter' }).click()

    const row = tree.getByTestId('program-tree-class')
    await page.assertVisible(row)
    assert.equal(await row.getAttribute('title'), LONG_CLASS_NAME)

    const label = row.getByText(LONG_CLASS_NAME, { exact: true })
    const style = await label.evaluate((element) => {
      // Runs in the browser; the server tsconfig has no DOM lib.
      const node = element as unknown as {
        scrollWidth: number
        clientWidth: number
      }
      const { getComputedStyle } = globalThis as unknown as {
        getComputedStyle: (el: unknown) => { textOverflow: string; whiteSpace: string }
      }
      const computed = getComputedStyle(element)
      return {
        textOverflow: computed.textOverflow,
        whiteSpace: computed.whiteSpace,
        clipped: node.scrollWidth > node.clientWidth,
      }
    })
    assert.equal(style.textOverflow, 'ellipsis')
    assert.equal(style.whiteSpace, 'nowrap')
    assert.isTrue(style.clipped)

    // The tree keeps its ~320px column however long the name.
    const box = await tree.boundingBox()
    assert.isAtMost(box!.width, 321)
  })

  test('narrow screens browse the tree behind a button', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { program } = await seedLinkedLevel(school)
    await program.merge({ name: 'Learn to Swim' }).save()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    await page.setViewportSize({ width: 600, height: 900 })

    const browse = page.getByRole('button', { name: 'Browse programs' })
    await page.assertVisible(browse)
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
    await page.assertNotVisible(tree.getByRole('link', { name: 'Learn to Swim' }))

    await browse.click()
    await page.assertVisible(tree.getByRole('link', { name: 'Learn to Swim' }))
    await page.getByRole('button', { name: 'Hide programs' }).click()
    await page.assertNotVisible(tree.getByRole('link', { name: 'Learn to Swim' }))
  })

  test('teachers see only active programs in the tree', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { program } = await seedLinkedLevel(school)
    await program.merge({ name: 'Learn to Swim' }).save()
    await ProgramFactory.apply('draft')
      .merge({ organisationId: school.organisationId, name: 'Draft Squad' })
      .create()
    const teacher = await UserFactory.apply('completed').create()
    await joinSchool(teacher, school, RoleName.TEACHER)
    await browserContext.loginAs(teacher)

    const page = await visit(route('programs.index'))
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
    await page.assertVisible(tree.getByRole('link', { name: 'Learn to Swim' }))
    await page.assertNotExists(page.getByText('Draft Squad'))
  })

  test('the landing pane lists programs and managers see Create program', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { program } = await seedLinkedLevel(school)
    await program.merge({ name: 'Learn to Swim', description: 'Our core lessons.' }).save()
    await ProgramFactory.apply('draft')
      .merge({ organisationId: school.organisationId, name: 'Draft Squad' })
      .create()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    const cards = page.getByRole('list', { name: 'Programs', exact: true })
    await page.assertVisible(cards.getByRole('link', { name: /Learn to Swim/ }))
    await page.assertVisible(cards.getByText('Our core lessons.'))
    await page.assertVisible(cards.getByText('1 Level', { exact: true }))
    // Managers see drafts, marked as such.
    await page.assertVisible(cards.getByRole('link', { name: /Draft Squad/ }))
    await page.assertVisible(
      cards.getByRole('link', { name: /Draft Squad/ }).getByText('Draft', { exact: true })
    )
    await page.assertVisible(page.getByRole('link', { name: 'Create program' }))

    // Teachers see the cards without Create program.
    const teacher = await UserFactory.apply('completed').create()
    await joinSchool(teacher, school, RoleName.TEACHER)
    await browserContext.clearCookies()
    await browserContext.loginAs(teacher)
    const teacherPage = await visit(route('programs.index'))
    await teacherPage.assertVisible(
      teacherPage
        .getByRole('list', { name: 'Programs' })
        .getByRole('link', { name: /Learn to Swim/ })
    )
    await teacherPage.assertNotExists(teacherPage.getByRole('link', { name: 'Create program' }))
  })
  test('classes with lessons this term are marked; instructors only on stages they staff', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { term } = await seedSwimYear(school)
    const { program, level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
    await program.merge({ name: 'Learn to Swim' }).save()
    await level.merge({ name: 'Level One' }).save()
    // Lessons on the Improver class; the teacher staffs only Starter.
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
    await ClassLesson.create({
      swimmingClassId: improver.id,
      date: DateTime.now().plus({ weeks: 1 }).startOf('week'),
    })
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })

    for (const [user, marked] of [
      [manager, true],
      [teacher, false],
    ] as const) {
      await browserContext.clearCookies()
      await browserContext.loginAs(user)
      const page = await visit(route('programs.index'))
      const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
      await tree.getByRole('button', { name: 'Expand Learn to Swim' }).click()
      await tree.getByRole('button', { name: 'Expand Level One' }).click()
      await tree.getByRole('button', { name: 'Expand Improver' }).click()
      await page.assertVisible(tree.getByText('Improver WTI000', { exact: true }))
      if (marked) {
        await page.assertExists(tree.getByText('Lessons this term'))
      } else {
        await page.assertNotExists(tree.getByText('Lessons this term'))
      }
    }
  })
})
