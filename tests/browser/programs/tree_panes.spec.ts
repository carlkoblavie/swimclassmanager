import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { InvitationFactory } from '#database/factories/invitation_factory'
import ClassLesson from '#models/class_lesson'
import Role from '#models/role'
import SchoolLevelSetting from '#models/school_level_setting'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

async function managerWithLevel() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const { swimYear, term } = await seedSwimYear(school)
  const seeded = await seedLinkedLevel(school)
  await seeded.program.merge({ name: 'Learn to Swim' }).save()
  await seeded.level.merge({ name: 'Level One' }).save()
  return { manager, school, swimYear, term, ...seeded }
}

test.group('Programs tree panes', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('clicking a level opens its class cards on the right without leaving the programs page', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, school, term, level, levelStages, curriculumClasses } =
      await managerWithLevel()
    const scheduled = await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      termId: term.id,
      curriculumClassId: curriculumClasses[0][0].id,
      code: 'ST91CL01',
      name: 'Water Confidence WTS001',
      durationMinutes: 30,
      location: null,
    })
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    await ClassLesson.createMany([
      { swimmingClassId: scheduled.id, date: monday },
      { swimmingClassId: scheduled.id, date: monday.plus({ days: 2 }) },
    ])
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
    await tree.getByRole('button', { name: 'Expand Learn to Swim' }).click()
    await tree.getByRole('link', { name: 'Level One' }).click()

    await page.assertPath(route('programs.index'))
    await page.assertQueryString({ levelId: String(level.id), termId: String(term.id) })
    const details = page.getByRole('region', { name: 'Details', exact: true })
    await page.assertVisible(details.getByRole('heading', { name: 'Level One' }))
    await page.assertVisible(details.getByText(/2 of 10 lessons generated/))
    await page.assertVisible(details.getByText('Stages from Watersmart, 1–2 of 2'))
    await page.assertNotExists(details.getByText('Classes', { exact: true }))
    // The stage groups sit under a plain "Levels" section label.
    await page.assertVisible(details.getByText('Levels', { exact: true }))

    // Class cards grouped under plain stage headings, with this term's lessons.
    const starter = details.getByRole('region', { name: 'Starter' })
    const improver = details.getByRole('region', { name: 'Improver' })
    const waterConfidence = starter.getByRole('link', { name: /Water Confidence WTS001/ })
    await page.assertVisible(waterConfidence)
    await page.assertVisible(waterConfidence.getByText('2 lessons this term'))
    await page.assertVisible(
      starter.getByRole('link', { name: /Body Position WTS002/ }).getByText('No lessons this term')
    )
    await page.assertVisible(improver.getByRole('link', { name: /Improver WTI000/ }))
    // No inline class details or scheduling on the Level.
    await page.assertNotExists(page.getByRole('button', { name: 'Schedule lessons' }))

    // A card opens the class, still on the Programs page.
    await waterConfidence.click()
    await page.assertPath(route('programs.index'))
    await page.assertQueryString({
      levelId: String(level.id),
      classId: String(curriculumClasses[0][0].id),
      termId: String(term.id),
    })
    await page.assertElementsCount(page.getByRole('button', { name: 'Schedule lessons' }), 1)
    await page.assertVisible(
      tree.getByTestId('program-tree-class').and(tree.locator('[aria-current="page"]'))
    )

    // A stage opens from the tree: its classes as the same cards.
    await tree.getByRole('link', { name: /^Starter/ }).click()
    await page.assertQueryString({ stageId: String(levelStages[0].id) })
    await page.assertVisible(
      details.getByRole('region', { name: 'Starter' }).getByRole('link', { name: /Body Position/ })
    )
    await page.assertNotExists(details.getByRole('region', { name: 'Improver' }))
  })

  test('the selected path is expanded on load and other programs collapsed', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, school, levelStages, level } = await managerWithLevel()
    const other = await seedLinkedLevel(school)
    await other.program.merge({ name: 'Beta Program' }).save()
    await other.level.merge({ name: 'Beta Level' }).save()
    await browserContext.loginAs(manager)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, stageId: levelStages[0].id } })
    )
    const tree = page.getByRole('navigation', { name: 'Programs', exact: true })
    await page.assertVisible(tree.getByRole('link', { name: 'Level One' }))
    await page.assertVisible(tree.getByText('Water Confidence WTS001', { exact: true }))
    // The selected stage is marked; its sibling stage stays closed.
    const stageLink = tree.getByRole('link', { name: /^Starter/ })
    assert.equal(await stageLink.getAttribute('aria-current'), 'page')
    await page.assertNotExists(tree.getByText('Improver WTI000', { exact: true }))
    // The other program stays collapsed.
    await page.assertVisible(tree.getByRole('link', { name: 'Beta Program' }))
    await page.assertNotExists(tree.getByRole('link', { name: 'Beta Level' }))

    // A program selection opens that program only.
    const programPage = await visit(
      route('programs.index', {}, { qs: { programId: other.program.id } })
    )
    const programTree = programPage.getByRole('navigation', { name: 'Programs', exact: true })
    await programPage.assertVisible(programTree.getByRole('link', { name: 'Beta Level' }))
    await programPage.assertNotExists(programTree.getByRole('link', { name: 'Level One' }))
  })

  test("program pane lists its levels with age group, fee and this term's lesson count", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, school, term, program, level, levelStages, curriculumClasses } =
      await managerWithLevel()
    const scheduled = await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      termId: term.id,
      curriculumClassId: curriculumClasses[0][0].id,
      code: 'ST91CL01',
      name: 'Water Confidence WTS001',
      durationMinutes: 30,
      location: null,
    })
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    await ClassLesson.createMany([
      { swimmingClassId: scheduled.id, date: monday },
      { swimmingClassId: scheduled.id, date: monday.plus({ days: 2 }) },
    ])
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index', {}, { qs: { programId: program.id } }))
    const main = page.getByRole('region', { name: 'Details', exact: true })
    const levelLink = main.getByRole('link', { name: 'Level One' })
    await page.assertVisible(levelLink)
    assert.equal(
      await levelLink.getAttribute('href'),
      `/programs?termId=${term.id}&levelId=${level.id}`
    )
    await page.assertVisible(main.getByText('4-7', { exact: true }))
    await page.assertVisible(main.getByText('Available', { exact: true }))
    await page.assertVisible(main.getByText(/GHS 50\.00/))
    await page.assertVisible(main.getByText(/2 of 10 lessons generated/))
    await page.assertVisible(main.getByText('Stages from Watersmart, 1–2 of 2'))
  })

  test("stage pane shows only that stage's instructors and classes", async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, school, level, levelStages } = await managerWithLevel()
    const coach = await UserFactory.apply('completed').create()
    await coach.merge({ fullName: 'Ama Mensah' }).save()
    const coachMembership = await joinSchool(coach, school, RoleName.TEACHER)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: coachMembership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })
    await browserContext.loginAs(manager)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, stageId: levelStages[0].id } })
    )
    const starter = page.getByRole('region', { name: 'Starter' })
    await page.assertVisible(starter.getByText('Lead: Ama Mensah'))
    await page.assertVisible(starter.getByRole('button', { name: 'Manage' }))
    await page.assertVisible(starter.getByText('Instructors', { exact: true }))
    await page.assertVisible(starter.getByText('Water Confidence WTS001', { exact: true }))
    await page.assertVisible(starter.getByText('Body Position WTS002', { exact: true }))
    await page.assertNotExists(page.getByRole('region', { name: 'Improver' }))
    await page.assertNotExists(page.getByText('Improver WTI000', { exact: true }))
    // A stage selection has no Level settings or curriculum panel.
    await page.assertNotExists(page.getByText('Level settings'))
  })

  test('managers see Edit/Activate/Remove, and a Settings drawer with the fee and curriculum link', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, program, level } = await managerWithLevel()
    await program.merge({ activatedAt: null }).save()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index', {}, { qs: { programId: program.id } }))
    await page.assertVisible(page.getByRole('button', { name: 'Activate' }))
    await page.assertVisible(page.getByRole('button', { name: 'Edit', exact: true }))
    await page.assertVisible(page.getByRole('button', { name: 'Remove Learn to Swim' }))
    // Levels are added from the edit page only.
    await page.assertNotExists(page.getByRole('button', { name: 'Add level' }))

    const levelPage = await visit(route('programs.index', {}, { qs: { levelId: level.id } }))
    // Settings live in a drawer opened from the Level header.
    await levelPage.assertNotExists(levelPage.getByLabel('Your fee (GHS)'))
    await levelPage.getByRole('button', { name: 'Settings', exact: true }).click()
    const drawer = levelPage.getByRole('dialog', { name: 'Level settings' })
    await levelPage.assertVisible(drawer)
    await levelPage.assertVisible(drawer.getByLabel('Your fee (GHS)'))
    await levelPage.assertVisible(drawer.getByRole('switch', { name: 'Available to your school' }))
    await levelPage.assertVisible(
      levelPage
        .getByRole('dialog', { name: 'Level settings' })
        .getByLabel('Curriculum', { exact: true })
    )
    await levelPage.assertVisible(levelPage.getByRole('button', { name: 'Save curriculum' }))
    await levelPage.assertNotExists(levelPage.getByRole('link', { name: 'Edit in Curriculum' }))
    await levelPage.assertNotExists(levelPage.getByRole('button', { name: 'Schedule lessons' }))
  })

  test('a teacher opening a level selection sees no manager controls and no member emails', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    const colleague = await UserFactory.apply('completed')
      .merge({ email: 'colleague.teacher@example.com' })
      .create()
    await joinSchool(colleague, school, RoleName.TEACHER)
    await seedSwimYear(school)
    const { program, level, levelStages } = await seedLinkedLevel(school)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.SUPPORTING,
    })
    await browserContext.loginAs(teacher)

    // The old Level URL opens the Level in the tree, read-only.
    const page = await visit(route('levels.show', { id: level.id }))
    await page.assertPath(route('programs.index'))
    await page.assertVisible(
      page.getByRole('region', { name: 'Details', exact: true }).getByRole('heading', {
        name: level.name,
      })
    )
    await page.assertNotExists(page.getByText('Level settings'))
    await page.assertNotExists(page.getByRole('button', { name: 'Settings', exact: true }))
    await page.assertNotExists(
      page.getByRole('dialog', { name: 'Level settings' }).getByLabel('Curriculum', { exact: true })
    )
    await page.assertNotExists(page.getByRole('button', { name: 'Save curriculum' }))
    await page.assertNotExists(page.getByRole('link', { name: 'Edit in Curriculum' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Manage' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Schedule lessons' }))
    const html = await page.content()
    assert.notInclude(html, 'colleague.teacher@example.com')
    assert.notInclude(html, owner.email)

    // Its stage, opened from the tree: classes read-only, no staffing or scheduling.
    const stagePage = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, stageId: levelStages[0].id } })
    )
    await stagePage.assertVisible(
      stagePage
        .getByRole('region', { name: 'Starter' })
        .getByText('Water Confidence WTS001', { exact: true })
    )
    await stagePage.assertNotExists(stagePage.getByRole('button', { name: 'Manage' }))
    await stagePage.assertNotExists(stagePage.getByText('Instructors', { exact: true }))
    await stagePage.assertNotExists(stagePage.getByRole('button', { name: 'Schedule lessons' }))
    assert.notInclude(await stagePage.content(), 'colleague.teacher@example.com')

    // The old program URL: no Edit, Activate or Remove.
    const programPage = await visit(route('programs.show', { id: program.id }))
    await programPage.assertPath(route('programs.index'))
    await programPage.assertQueryString({ programId: String(program.id) })
    await programPage.assertVisible(
      programPage.getByRole('region', { name: 'Details' }).getByRole('link', { name: level.name })
    )
    await programPage.assertNotExists(programPage.getByRole('button', { name: 'Edit' }))
    await programPage.assertNotExists(programPage.getByRole('button', { name: 'Activate' }))
    await programPage.assertNotExists(
      programPage.getByRole('button', { name: `Remove ${program.name}` })
    )
    await programPage.assertNotExists(programPage.getByRole('button', { name: 'Add level' }))
    assert.notInclude(await programPage.content(), 'colleague.teacher@example.com')
  })

  test('/levels/:id and /programs/:id redirect into the tree', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, term, program, level } = await managerWithLevel()
    await browserContext.loginAs(manager)

    const levelPage = await visit(
      route('levels.show', { id: level.id }, { qs: { termId: term.id } })
    )
    await levelPage.assertPath(route('programs.index'))
    await levelPage.assertQueryString({ levelId: String(level.id), termId: String(term.id) })
    await levelPage.assertVisible(
      levelPage
        .getByRole('region', { name: 'Details', exact: true })
        .getByRole('heading', { name: 'Level One' })
    )

    const programPage = await visit(route('programs.show', { id: program.id }))
    await programPage.assertPath(route('programs.index'))
    await programPage.assertQueryString({ programId: String(program.id) })
    await programPage.assertVisible(
      programPage.getByRole('region', { name: 'Details' }).getByRole('link', { name: 'Level One' })
    )
  })

  test("another organisation's program and level do not open in the tree", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager } = await managerWithLevel()
    const foreign = await ProgramFactory.merge({ name: 'Foreign Program' }).create()
    const foreignLevel = await LevelFactory.merge({ programId: foreign.id }).create()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    for (const url of [
      route('programs.show', { id: foreign.id }),
      route('levels.show', { id: foreignLevel.id }),
      route('programs.index', {}, { qs: { programId: foreign.id } }),
      route('programs.index', {}, { qs: { levelId: foreignLevel.id } }),
    ]) {
      const response = await page.goto(new URL(url, page.url()).href)
      assert.equal(response?.status(), 404, url)
    }
  })

  test('saving level settings returns to the level selection keeping termId', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, school, swimYear, level } = await managerWithLevel()
    const later = await swimYear.related('terms').create({
      name: 'Term 2',
      position: 2,
      startsOn: DateTime.now().plus({ months: 6 }).startOf('month'),
      endsOn: DateTime.now().plus({ months: 8 }).endOf('month'),
    })
    await browserContext.loginAs(manager)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, termId: later.id } })
    )
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    // Wait for the drawer to finish sliding in.
    await page.getByLabel('Your fee (GHS)').click()
    await page.getByLabel('Your fee (GHS)').fill('75')
    await page.getByRole('switch', { name: 'Available to your school' }).uncheck({ force: true })
    await page.getByRole('button', { name: 'Save settings' }).click()

    // A changed fee asks first; Cancel saves nothing.
    const confirm = page.getByRole('dialog', { name: 'Confirm change' })
    await page.assertVisible(
      confirm.getByText('Change the fee for Level One from GHS 50.00 to GHS 75.00?')
    )
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await page.assertNotExists(page.getByRole('dialog', { name: 'Confirm change' }))
    assert.isNull(
      await SchoolLevelSetting.query()
        .where('schoolId', school.id)
        .where('levelId', level.id)
        .first()
    )

    await page.getByRole('button', { name: 'Save settings' }).click()
    await confirm.getByRole('button', { name: 'Change fee' }).click()

    await page.assertVisible(page.getByText('Level settings updated.'))
    await page.assertPath(route('programs.index'))
    await page.assertQueryString({ levelId: String(level.id), termId: String(later.id) })
    await page.assertVisible(
      page.getByRole('region', { name: 'Details' }).getByText('Unavailable', { exact: true })
    )
    await page.assertVisible(page.getByRole('region', { name: 'Details' }).getByText(/GHS 75\.00/))

    const setting = await SchoolLevelSetting.query()
      .where('schoolId', school.id)
      .where('levelId', level.id)
      .firstOrFail()
    assert.equal(setting.fee, 7500)
    assert.isFalse(Boolean(setting.available))
  })

  test('changing the curriculum stages asks first', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, level } = await managerWithLevel()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index', {}, { qs: { levelId: level.id } }))
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    // Availability alone saves without a prompt.
    // Wait for the drawer to finish sliding in.
    await page.getByLabel('Your fee (GHS)').click()
    await page.getByRole('switch', { name: 'Available to your school' }).uncheck({ force: true })
    await page.getByRole('button', { name: 'Save settings' }).click()
    await page.assertVisible(page.getByText('Level settings updated.'))
    await page.assertNotExists(page.getByRole('dialog', { name: 'Confirm change' }))

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByLabel('2  Improver').uncheck()
    await page.getByRole('button', { name: 'Save curriculum' }).click()
    const confirm = page.getByRole('dialog', { name: 'Confirm change' })
    await page.assertVisible(confirm.getByText(/Change this Level's curriculum stages/))
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await level.refresh()
    assert.equal(level.stageCount, 2)

    await page.getByRole('button', { name: 'Save curriculum' }).click()
    await confirm.getByRole('button', { name: 'Change curriculum' }).click()
    await page.assertVisible(page.getByText(/Level linked to Watersmart, stage 1\./))
    await level.refresh()
    assert.equal(level.stageCount, 1)
  })

  test("instructor labels never reach a teacher's stage or class selection", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const { term } = await seedSwimYear(school)
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    // A colleague without a name is labelled by email; so is a pending invitee.
    const colleague = await UserFactory.apply('completed')
      .merge({ email: 'nameless.colleague@example.com' })
      .create()
    await colleague.merge({ fullName: null }).save()
    const colleagueMembership = await joinSchool(colleague, school, RoleName.TEACHER)
    const teacherRole = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacherRole.id,
      email: 'pending.invitee@example.com',
      inviteeFirstName: null,
      inviteeLastName: null,
    }).create()
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
    for (const [membershipId, invitationId, role] of [
      [membership.id, null, ClassInstructorRole.LEAD],
      [colleagueMembership.id, null, ClassInstructorRole.SUPPORTING],
      [null, invitation.id, ClassInstructorRole.SUPPORTING],
    ] as const) {
      await StageInstructor.create({
        schoolId: school.id,
        levelStageId: levelStages[0].id,
        membershipId,
        invitationId,
        role,
      })
    }
    const scheduled = await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      termId: term.id,
      curriculumClassId: curriculumClasses[0][0].id,
      code: 'ST91CL01',
      name: 'Water Confidence WTS001',
      durationMinutes: 30,
      location: null,
    })
    await ClassLesson.create({
      swimmingClassId: scheduled.id,
      date: DateTime.now().plus({ weeks: 1 }).startOf('week'),
    })
    await browserContext.loginAs(teacher)

    for (const qs of [
      { levelId: level.id },
      { levelId: level.id, stageId: levelStages[0].id },
      { levelId: level.id, classId: curriculumClasses[0][0].id },
    ]) {
      const page = await visit(route('programs.index', {}, { qs }))
      await page.assertVisible(
        page
          .getByRole('region', { name: 'Details', exact: true })
          .getByText('Water Confidence WTS001', { exact: true })
          .first()
      )
      const html = await page.content()
      assert.notInclude(html, 'nameless.colleague@example.com', JSON.stringify(qs))
      assert.notInclude(html, 'pending.invitee@example.com', JSON.stringify(qs))
    }
  })

  test("a class outside the Level's stages does not open", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, school, level, curriculumClasses } = await managerWithLevel()
    // Another Level of the organisation, linked to stage 1 only of its own curriculum.
    const other = await seedLinkedLevel(school, {
      stageCount: 1,
      classNamesByStage: [['Other Starter OS001'], ['Other Improver OI001']],
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    for (const qs of [
      // A class of another curriculum.
      { levelId: level.id, classId: other.curriculumClasses[0][0].id },
      // A class of this curriculum's stage 2, which the other Level does not link.
      { levelId: other.level.id, classId: other.curriculumClasses[1][0].id },
    ]) {
      const response = await page.goto(
        new URL(route('programs.index', {}, { qs }), page.url()).href
      )
      assert.equal(response?.status(), 404, JSON.stringify(qs))
    }
    const ok = await page.goto(
      new URL(
        route(
          'programs.index',
          {},
          { qs: { levelId: level.id, classId: curriculumClasses[0][0].id } }
        ),
        page.url()
      ).href
    )
    assert.equal(ok?.status(), 200)
  })
})
