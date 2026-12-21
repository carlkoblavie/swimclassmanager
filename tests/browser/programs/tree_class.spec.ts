import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { InvitationFactory } from '#database/factories/invitation_factory'
import Role from '#models/role'
import SwimYear from '#models/swim_year'
import { SchoolFactory } from '#database/factories/school_factory'
import ClassLesson from '#models/class_lesson'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import type School from '#models/school'
import SkillBankSkill from '#models/skill_bank_skill'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'
import { RoleName } from '#values/role'

const lessonDay = (date: DateTime) => date.toFormat('ccc d LLL yyyy')

/**
 * A school with a linked Level (Starter: Water Confidence, Body Position; Improver) whose
 * first class has a goal and a skill, and a later second term.
 */
async function schoolWithLevel(school: School) {
  const { swimYear, term } = await seedSwimYear(school)
  const laterTerm = await swimYear.related('terms').create({
    name: 'Term 2',
    position: 2,
    startsOn: DateTime.now().plus({ months: 6 }).startOf('month'),
    endsOn: DateTime.now().plus({ months: 11 }).endOf('month'),
  })
  const seeded = await seedLinkedLevel(school)
  await seeded.level.merge({ name: 'Level One' }).save()
  const curriculumClass = seeded.curriculumClasses[0][0]
  curriculumClass.mainObjective = 'Enter the water calmly'
  await curriculumClass.save()
  await CurriculumClassGoal.create({
    curriculumClassId: curriculumClass.id,
    position: 1,
    text: 'Blow bubbles for five seconds',
  })
  const skill = await SkillBankSkill.create({
    organisationId: school.organisationId,
    sourceType: 'custom',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name: 'Submerge face',
    description: null,
    passCriteria: null,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
  await curriculumClass.related('skills').attach([skill.id])
  return { ...seeded, term, laterTerm, curriculumClass }
}

async function managerSchool() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  return { manager, school, ...(await schoolWithLevel(school)) }
}

async function instance(
  school: School,
  seeded: Awaited<ReturnType<typeof schoolWithLevel>>,
  termId: number,
  extra: Partial<SwimmingClass> = {}
) {
  return SwimmingClass.create({
    schoolId: school.id,
    levelId: seeded.level.id,
    levelStageId: seeded.levelStages[0].id,
    termId,
    curriculumClassId: seeded.curriculumClass.id,
    code: 'ST91CL01',
    name: seeded.curriculumClass.name,
    durationMinutes: 30,
    location: 'Pool A',
    weekday: 1,
    startTime: '17:00',
    ...extra,
  })
}

test.group('Programs tree class selection', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test("class selection shows the full class page for this term's class", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const seeded = await managerSchool()
    const { manager, school, term, level, curriculumClass } = seeded
    const swimmingClass = await instance(school, seeded, term.id)
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    await ClassLesson.create({ swimmingClassId: swimmingClass.id, date: monday })
    await browserContext.loginAs(manager)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, classId: curriculumClass.id } })
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })

    // The class page: hero, lessons and Schedule lessons, inside the tree.
    await page.assertVisible(details.getByRole('heading', { name: 'Water Confidence WTS001' }))
    await page.assertVisible(details.getByText('Monday · 5:00 PM'))
    await page.assertVisible(details.getByRole('heading', { name: 'Lessons' }))
    await page.assertVisible(details.getByText(lessonDay(monday)).first())
    // Details always open: aim, goals, skills and prerequisites with no toggle.
    await page.assertVisible(details.getByText('Enter the water calmly').first())
    await page.assertVisible(details.getByText('• Blow bubbles for five seconds').first())
    await page.assertVisible(details.getByText('Skills: Submerge face'))
    await page.assertVisible(details.getByText(/Pre-requisite/))
    await page.assertNotExists(details.getByRole('button', { name: 'View details' }))
    // No class codes in the tree, and the program and Level links stay in the tree.
    await page.assertNotExists(details.getByText('ST91CL01'))
    // Term comes off class contents everywhere they're shown, including this pane.
    await page.assertNotExists(details.getByText('Term', { exact: true }))
    await page.assertNotExists(details.getByText('Term dates', { exact: true }))
    assert.equal(
      await details.getByRole('link', { name: 'Level One' }).last().getAttribute('href'),
      route('programs.index', {}, { qs: { termId: term.id, levelId: level.id } })
    )

    // Schedule lessons opens its form in place.
    await page.assertElementsCount(details.getByRole('button', { name: 'Schedule lessons' }), 1)
    await details.getByRole('button', { name: 'Schedule lessons' }).click()
    await page.assertVisible(details.getByLabel('Start date'))
    await page.assertPath(route('programs.index'))
  })

  test('class selection without lessons this term shows curriculum details expanded and Schedule lessons', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { manager, level, curriculumClass } = await managerSchool()
    await browserContext.loginAs(manager)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, classId: curriculumClass.id } })
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })

    await page.assertVisible(details.getByText('30 min · No lessons yet'))
    // Goals and skills are visible on load: no "View details" toggle.
    await page.assertVisible(details.getByText('Blow bubbles for five seconds'))
    await page.assertVisible(details.getByText('Submerge face'))
    await page.assertNotExists(details.getByRole('button', { name: 'View details' }))
    await page.assertNotExists(details.getByRole('heading', { name: 'Lessons' }))
    await page.assertVisible(details.getByRole('button', { name: 'Schedule lessons' }))
  })

  test("switching term keeps the class selected and shows that term's class", async ({
    visit,
    route,
    browserContext,
  }) => {
    const seeded = await managerSchool()
    const { manager, school, term, laterTerm, level, curriculumClass } = seeded
    const swimmingClass = await instance(school, seeded, laterTerm.id)
    const later = laterTerm.startsOn.plus({ weeks: 1 }).startOf('week')
    // The seeded Term 1 spans the whole year: the lesson names its cycle.
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: later,
      termId: laterTerm.id,
    })
    await browserContext.loginAs(manager)

    // The current term: not running yet, the unscheduled state.
    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, classId: curriculumClass.id } })
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })
    await page.assertVisible(details.getByText('30 min · No lessons yet'))

    // Term 2: the same class selected, now its class page.
    await page.getByLabel('Term', { exact: true }).first().click()
    await page.getByRole('option', { name: 'Term 2' }).click()
    await page.assertQueryString({
      termId: String(laterTerm.id),
      levelId: String(level.id),
      classId: String(curriculumClass.id),
    })
    await page.assertVisible(details.getByRole('heading', { name: 'Lessons' }))
    await page.assertVisible(details.getByText(lessonDay(later)).first())

    // And back: the unscheduled state again.
    await page.getByLabel('Term', { exact: true }).first().click()
    await page.getByRole('option', { name: 'Term 1' }).click()
    await page.assertQueryString({ termId: String(term.id), classId: String(curriculumClass.id) })
    await page.assertVisible(details.getByText('30 min · No lessons yet'))
  })

  test("/classes/:id redirects managers and teachers to the class selection on its next lesson's term", async ({
    visit,
    route,
    browserContext,
  }) => {
    const seeded = await managerSchool()
    const { manager, school, laterTerm, level, curriculumClass, levelStages } = seeded
    const swimmingClass = await instance(school, seeded, laterTerm.id)
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: laterTerm.startsOn.plus({ weeks: 1 }).startOf('week'),
      termId: laterTerm.id,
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

    for (const user of [manager, teacher]) {
      await browserContext.clearCookies()
      await browserContext.loginAs(user)
      const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))
      await page.assertPath(route('programs.index'))
      await page.assertQueryString({
        termId: String(laterTerm.id),
        levelId: String(level.id),
        classId: String(curriculumClass.id),
      })
      await page.assertVisible(
        page
          .getByRole('region', { name: 'Details', exact: true })
          .getByRole('heading', { name: 'Water Confidence WTS001' })
      )
    }
  })

  test('/classes/:id?editLessonId=N opens the lesson editor in the tree', async ({
    visit,
    route,
    browserContext,
  }) => {
    const seeded = await managerSchool()
    const { manager, school, term, level, curriculumClass } = seeded
    const swimmingClass = await instance(school, seeded, term.id)
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    const lesson = await ClassLesson.create({ swimmingClassId: swimmingClass.id, date: monday })
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('swimming_classes.show', { id: swimmingClass.id })}?editLessonId=${lesson.id}`
    )

    await page.assertPath(route('programs.index'))
    await page.assertQueryString({
      termId: String(term.id),
      levelId: String(level.id),
      classId: String(curriculumClass.id),
      editLessonId: String(lesson.id),
    })
    const details = page.getByRole('region', { name: 'Details', exact: true })
    await page.assertVisible(details.getByRole('button', { name: 'Save lesson' }))
    await page.assertVisible(details.getByLabel('Lesson notes (optional)'))
  })

  test('parents see the standalone class page', async ({ visit, route, browserContext }) => {
    const parent = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: parent.id }).create()
    await joinSchool(parent, school, RoleName.PARENT)
    const seeded = await schoolWithLevel(school)
    const swimmingClass = await instance(school, seeded, seeded.term.id)
    await browserContext.loginAs(parent)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertPath(route('swimming_classes.show', { id: swimmingClass.id }))
    await page.assertVisible(page.getByRole('heading', { name: 'Water Confidence WTS001' }))
    await page.assertNotExists(page.getByRole('navigation', { name: 'Programs', exact: true }))
    // No Programs links for members who can't open Programs.
    await page.assertNotExists(page.getByRole('link', { name: 'Level One' }))
  })

  test("a cancelled class's /classes/:id opens the standalone page", async ({
    visit,
    route,
    browserContext,
  }) => {
    const seeded = await managerSchool()
    const { manager, school, term } = seeded
    const swimmingClass = await instance(school, seeded, term.id, { cancelledAt: DateTime.now() })
    await browserContext.loginAs(manager)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertPath(route('swimming_classes.show', { id: swimmingClass.id }))
    await page.assertVisible(page.getByText('Cancelled', { exact: true }))
    await page.assertNotExists(page.getByRole('navigation', { name: 'Programs', exact: true }))
  })

  test("a teacher selecting a class in a stage they don't staff sees no learners", async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const seeded = await managerSchool()
    const { school, term, level, curriculumClass, levelStages } = seeded
    const swimmingClass = await instance(school, seeded, term.id)
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: monday,
      objectives: 'Secret lesson plan',
    })
    const colleague = await UserFactory.apply('completed')
      .merge({ email: 'starter.lead@example.com' })
      .create()
    await colleague.merge({ fullName: null }).save()
    const colleagueMembership = await joinSchool(colleague, school, RoleName.TEACHER)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: colleagueMembership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })
    // The teacher leads Improver, not Starter.
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[1].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })
    await browserContext.loginAs(teacher)

    const page = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, classId: curriculumClass.id } })
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })

    await page.assertVisible(details.getByRole('heading', { name: 'Water Confidence WTS001' }))
    await page.assertVisible(details.getByText('No lessons planned yet.'))
    await page.assertNotExists(details.getByText(lessonDay(monday)))
    await page.assertNotExists(details.getByRole('button', { name: 'Schedule lessons' }))
    await page.waitForLoadState('networkidle')
    const html = await page.content()
    assert.notInclude(html, 'Secret lesson plan')
    assert.notInclude(html, 'starter.lead@example.com')
  })

  test('a class from a past swim year opens its standalone page, lesson links included', async ({
    visit,
    route,
    browserContext,
  }) => {
    const seeded = await managerSchool()
    const { manager, school } = seeded
    const startsOn = DateTime.now().minus({ years: 2 }).startOf('year')
    const pastYear = await SwimYear.create({
      schoolId: school.id,
      name: String(startsOn.year),
      startsOn,
      endsOn: startsOn.endOf('year'),
    })
    const pastTerm = await pastYear.related('terms').create({
      name: 'Old Term',
      position: 1,
      startsOn,
      endsOn: startsOn.endOf('year'),
    })
    const swimmingClass = await instance(school, seeded, pastTerm.id)
    const first = startsOn.plus({ weeks: 2 }).startOf('week')
    await ClassLesson.create({ swimmingClassId: swimmingClass.id, date: first })
    const second = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: first.plus({ weeks: 1 }),
      objectives: 'Kick on the back',
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))
    await page.assertPath(route('swimming_classes.show', { id: swimmingClass.id }))
    await page.assertVisible(
      page.getByRole('heading', { name: 'Water Confidence WTS001', level: 1 })
    )
    await page.assertVisible(page.getByText(lessonDay(first)).first())
    await page.assertVisible(page.getByText(lessonDay(second.date)).first())

    // A lesson link focuses that lesson on the same page.
    const focused = await visit(
      `${route('swimming_classes.show', { id: swimmingClass.id })}?lessonId=${second.id}`
    )
    await focused.assertPath(route('swimming_classes.show', { id: swimmingClass.id }))
    await focused.assertNotExists(
      focused.getByRole('heading', { name: 'Water Confidence WTS001', level: 1 })
    )
    await focused.assertVisible(focused.getByText(lessonDay(second.date)).first())
    await focused.assertVisible(focused.getByText(/1 remaining/))
  })

  test('a teacher sees their stage instructors by name, never by email', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const seeded = await managerSchool()
    const { school, term, levelStages } = seeded
    const swimmingClass = await instance(school, seeded, term.id)
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.now().plus({ weeks: 1 }).startOf('week'),
    })
    // The completed state names users: set the names after creating them.
    const lead = await UserFactory.apply('completed').create()
    await lead.merge({ fullName: 'Ama Mensah' }).save()
    const leadMembership = await joinSchool(lead, school, RoleName.TEACHER)
    const nameless = await UserFactory.apply('completed')
      .merge({ email: 'nameless.colleague@example.com' })
      .create()
    await nameless.merge({ fullName: null }).save()
    const namelessMembership = await joinSchool(nameless, school, RoleName.TEACHER)
    const teacherRole = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacherRole.id,
      email: 'pending.invitee@example.com',
      inviteeFirstName: null,
      inviteeLastName: null,
    }).create()
    const teacher = await UserFactory.apply('completed').create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    for (const [membershipId, invitationId, role] of [
      [leadMembership.id, null, ClassInstructorRole.LEAD],
      [namelessMembership.id, null, ClassInstructorRole.SUPPORTING],
      [null, invitation.id, ClassInstructorRole.SUPPORTING],
      [membership.id, null, ClassInstructorRole.SUPPORTING],
    ] as const) {
      await StageInstructor.create({
        schoolId: school.id,
        levelStageId: levelStages[0].id,
        membershipId,
        invitationId,
        role,
      })
    }
    await browserContext.loginAs(teacher)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))
    await page.assertPath(route('programs.index'))
    const details = page.getByRole('region', { name: 'Details', exact: true })
    await page.assertVisible(details.getByText('Ama Mensah').first())
    await page.assertVisible(details.getByText('Invited instructor').first())
    await page.assertVisible(details.getByText('Instructor', { exact: true }).first())
    await page.waitForLoadState('networkidle')
    const html = await page.content()
    assert.notInclude(html, 'nameless.colleague@example.com')
    assert.notInclude(html, 'pending.invitee@example.com')
  })
})
