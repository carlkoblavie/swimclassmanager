import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import { InvitationFactory } from '#database/factories/invitation_factory'
import Role from '#models/role'
import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import ClassSkill from '#models/class_skill'
import LessonActivity from '#models/lesson_activity'
import { seedRoles, joinSchool, seedCurriculum, seedBankSkill } from '#tests/helpers'
import { RoleName } from '#values/role'

test.group('Swimming classes show', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('members view a class with its schedule and curriculum', async ({
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.PARENT)
    const { level, stage, skill, activity } = await seedCurriculum({
      organisationId: school.organisationId,
    })
    const bankSkill = await seedBankSkill(school.organisationId, skill)
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: stage.id,
      name: 'Monday Splash',
      code: 'AQT-4820',
      weekday: 1,
      startTime: '17:00',
      durationMinutes: 45,
    }).create()
    await ClassSkill.create({
      swimmingClassId: swimmingClass.id,
      skillBankSkillId: bankSkill.id,
      levelStageSkillId: skill.id,
    })
    const lesson = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.fromISO('2026-07-13'),
    })
    await LessonActivity.create({ classLessonId: lesson.id, levelStageActivityId: activity.id })
    await browserContext.loginAs(user)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible(page.getByText('Monday Splash', { exact: true }).first())
    await page.assertVisible('text=AQT-4820')
    // Schedule facts live in separate meta-strip cells on the hero.
    await page.assertVisible('text=Monday · 5:00 PM')
    await page.assertVisible(page.getByText('#1', { exact: true }))
    await page.assertVisible(page.getByText('45 min', { exact: true }).first())
    await page.assertVisible(page.getByText('Monday 13 Jul 2026', { exact: true }).first())
    await page.assertVisible(page.getByText('Waist movement', { exact: true }).first())
    // The skill appears in both the focus line and its lesson group header.
    await page.assertVisible(page.getByText('Hip rotation').first())
    await page.assertVisible('text=Pass')
    await page.assertVisible('text=Smooth circles both directions')
    await page.assertVisible('text=Standing twists')
  })

  test("class and lessons pages do not send colleagues' contact details", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const teacher = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: teacher.id }).create()
    await joinSchool(teacher, school, RoleName.TEACHER)
    const colleague = await UserFactory.apply('completed')
      .merge({ email: 'colleague.teacher@example.com' })
      .create()
    await joinSchool(colleague, school, RoleName.TEACHER)
    const teacherRole = await Role.findByOrFail('name', RoleName.TEACHER)
    await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacherRole.id,
      email: 'invited.teacher@example.com',
    }).create()
    const { level, stage } = await seedCurriculum({ organisationId: school.organisationId })
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: stage.id,
      name: 'Monday Splash',
    }).create()
    await browserContext.loginAs(teacher)

    for (const url of [
      route('swimming_classes.show', { id: swimmingClass.id }),
      `${route('lessons.index')}?classId=${swimmingClass.id}`,
    ]) {
      const page = await visit(url)
      await page.waitForLoadState('networkidle')
      const html = await page.content()
      assert.notInclude(html, 'colleague.teacher@example.com', url)
      assert.notInclude(html, 'invited.teacher@example.com', url)
    }
  })

  test('members cannot view another school class', async ({ visit, route, browserContext }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.PARENT)
    const other = await SwimmingClassFactory.merge({ name: 'Hidden Class' }).create()
    await browserContext.loginAs(user)

    const page = await visit(route('swimming_classes.show', { id: other.id }))

    await page.assertNotExists('text=Hidden Class')
  })

  test('managers see no edit or cancel controls: classes come from the curriculum', async ({
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const swimmingClass = await SwimmingClassFactory.merge({ schoolId: school.id }).create()
    await browserContext.loginAs(user)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible(`text=${swimmingClass.name}`)
    await page.assertNotExists(page.getByRole('link', { name: 'Edit class' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Cancel class' }))
  })

  test('non-managers do not see edit or cancel controls', async ({
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.PARENT)
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      name: 'View Only Class',
    }).create()
    await browserContext.loginAs(user)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible('text=View Only Class')
    await page.assertNotExists(page.getByRole('link', { name: 'Edit class' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Cancel class' }))
    // Term comes off class contents everywhere they're shown, including the
    // standalone class page.
    await page.assertNotExists(page.getByText('Term', { exact: true }))
    await page.assertNotExists(page.getByText('Term dates', { exact: true }))
  })
})
