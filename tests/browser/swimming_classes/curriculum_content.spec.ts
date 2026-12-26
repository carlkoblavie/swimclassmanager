import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import ClassSkill from '#models/class_skill'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import SkillBankSkill from '#models/skill_bank_skill'
import StageInstructor from '#models/stage_instructor'
import { ClassInstructorRole } from '#values/class_instructor_role'
import type School from '#models/school'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { SkillBankFamilyKey } from '#values/skill_bank_family'
import { RoleName } from '#values/role'

function bankSkill(organisationId: number, name: string) {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'custom',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name,
    description: null,
    passCriteria: `${name} pass criteria`,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
}

/** A manager and a scheduled instance of the Level's first curriculum class. */
async function scheduledClass(school: School) {
  const { term } = await seedSwimYear(school)
  const linked = await seedLinkedLevel(school)
  const curriculumClass = linked.curriculumClasses[0][0]
  const swimmingClass = await SwimmingClassFactory.merge({
    schoolId: school.id,
    termId: term.id,
    levelId: linked.level.id,
    levelStageId: linked.levelStages[0].id,
    curriculumClassId: curriculumClass.id,
    name: curriculumClass.name,
    aim: 'Old class aim',
  }).create()
  return { ...linked, term, curriculumClass, swimmingClass }
}

test.group('Class content from the curriculum', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('the class filter includes unscheduled placements and resets with the stage', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { program, level, levelStages, curriculumClasses, swimmingClass } =
      await scheduledClass(school)
    await browserContext.loginAs(manager)
    const page = await visit(route('swimming_classes.index'))
    const filter = page.getByLabel('Filter by class')
    await page.getByLabel('Filter by program').selectOption({ label: program.name })
    await page.getByLabel('Filter by level').selectOption({ label: level.name })
    const stage = page.getByLabel('Filter by stage')
    await stage.selectOption({ label: levelStages[0].name })
    await filter.selectOption({ label: curriculumClasses[0][1].name })
    await page.assertVisible('text=No scheduled classes for this selection yet.')
    await filter.selectOption({ label: curriculumClasses[0][0].name })
    await page.assertVisible(
      page.getByText(swimmingClass.name, { exact: true }).and(page.getByRole('paragraph'))
    )
    await stage.selectOption({ label: levelStages[1].name })
    assert.equal(await filter.inputValue(), 'all')
    assert.deepEqual(await filter.locator('option').allTextContents(), [
      'All classes',
      curriculumClasses[1][0].name,
    ])
  })

  test('instructors can filter only their staffed stage even before scheduling', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const teacher = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: teacher.id }).create()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    const { levelStages, curriculumClasses } = await seedLinkedLevel(school)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[1].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })
    await browserContext.loginAs(teacher)
    const page = await visit(route('swimming_classes.index'))
    const filter = page.getByLabel('Filter by class')
    await page.assertVisible(filter)
    assert.deepEqual(await filter.locator('option').allTextContents(), [
      'All classes',
      curriculumClasses[1][0].name,
    ])
  })

  test('editing the curriculum class name/objective shows on the class page', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { curriculumClass, swimmingClass } = await scheduledClass(school)
    curriculumClass.name = 'Renamed Splash'
    curriculumClass.mainObjective = 'Glide on the front for five metres'
    await curriculumClass.save()
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      position: 1,
      text: 'Push and glide unaided',
    })
    // A scheduled lesson, so the class page (not the unscheduled curriculum card) opens.
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.now().plus({ weeks: 1 }).startOf('week'),
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible(page.getByRole('heading', { name: 'Renamed Splash' }))
    await page.assertVisible(page.getByText('Glide on the front for five metres').first())
    await page.assertVisible(page.getByText('• Push and glide unaided').first())
    await page.assertNotExists(page.getByText('Old class aim'))
  })

  test('class page skills come from the curriculum class', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { curriculumClass, swimmingClass } = await scheduledClass(school)
    const frontFloat = await bankSkill(school.organisationId, 'Front float')
    const oldSkill = await bankSkill(school.organisationId, 'Old skill')
    await curriculumClass.related('skills').attach([frontFloat.id])
    await ClassSkill.create({ swimmingClassId: swimmingClass.id, skillBankSkillId: oldSkill.id })
    // A planned lesson with no skills of its own shows the class's skills.
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.now().plus({ weeks: 1 }).startOf('week'),
      objectives: 'Float on the front',
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible(page.getByText('Front float', { exact: true }).first())
    await page.assertNotExists(page.getByText('Old skill', { exact: true }))
  })

  test('a lesson keeps showing a skill removed from the curriculum class', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { curriculumClass, swimmingClass } = await scheduledClass(school)
    const sculling = await bankSkill(school.organisationId, 'Sculling')
    const backFloat = await bankSkill(school.organisationId, 'Back float')
    await curriculumClass.related('skills').attach([sculling.id, backFloat.id])
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.now().plus({ weeks: 1 }).startOf('week'),
      objectives: 'Scull on the back',
      skills: JSON.stringify([sculling.id]),
    })
    await curriculumClass.related('skills').detach([sculling.id])
    await browserContext.loginAs(manager)

    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible(page.getByText('Sculling', { exact: true }).first())
    await page.assertNotExists(page.getByText('Back float', { exact: true }))
  })

  test('an unscheduled curriculum class row on Programs shows its details', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await seedSwimYear(school)
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school, {
      classNamesByStage: [['Stroke Correction INT000'], []],
    })
    const curriculumClass = curriculumClasses[0][0]
    curriculumClass.mainObjective = 'Fix the freestyle catch'
    await curriculumClass.save()
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      position: 1,
      text: 'Swim 10 metres with a high elbow',
    })
    const catchSkill = await bankSkill(school.organisationId, 'High elbow catch')
    await curriculumClass.related('skills').attach([catchSkill.id])
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('programs.index')}?levelId=${level.id}&stageId=${levelStages[0].id}`
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })

    await page.assertVisible(details.getByText('Stroke Correction INT000', { exact: true }))
    await page.assertVisible(details.getByText('No lessons this term'))

    // Opening the class card shows its details, already open.
    await details.getByRole('link', { name: /Stroke Correction INT000/ }).click()
    await page.assertVisible(page.getByRole('button', { name: 'Schedule lessons' }))

    await page.assertVisible(page.getByText('Fix the freestyle catch').last())
    await page.assertVisible(page.getByText('Swim 10 metres with a high elbow'))
    await page.assertVisible(page.getByText('High elbow catch'))
  })

  test('editing a lesson keeps a saved objective the curriculum no longer lists', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { curriculumClass, swimmingClass } = await scheduledClass(school)
    const frontFloat = await bankSkill(school.organisationId, 'Front float')
    await curriculumClass.related('skills').attach([frontFloat.id])
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      position: 1,
      text: 'New goal',
    })
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    const focused = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: monday,
      objectives: 'New goal',
    })
    // An older lesson planned against the class's own goals, before the curriculum.
    const older = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: monday.plus({ days: 2 }),
      objectives: 'Old goal',
      skills: JSON.stringify([frontFloat.id]),
    })
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('swimming_classes.show', { id: swimmingClass.id })}?lessonId=${focused.id}`
    )
    await page
      .getByRole('button', { name: `Edit ${older.date.toFormat('ccc d LLL yyyy')}` })
      .click()

    const oldGoal = page.getByRole('checkbox', { name: 'Old goal' })
    await page.assertVisible(oldGoal)
    await page.assertChecked(oldGoal)
    await page.assertNotChecked(page.getByRole('checkbox', { name: 'New goal' }))
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible(page.getByText('Lesson updated.'))

    await older.refresh()
    assert.include((older.objectives ?? '').split('\n'), 'Old goal')
  })

  test('editing a lesson lists a saved skill the curriculum dropped and lets it be unticked', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { curriculumClass, swimmingClass } = await scheduledClass(school)
    const frontFloat = await bankSkill(school.organisationId, 'Front float')
    const backFloat = await bankSkill(school.organisationId, 'Back float')
    await curriculumClass.related('skills').attach([frontFloat.id])
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      position: 1,
      text: 'New goal',
    })
    const monday = DateTime.now().plus({ weeks: 1 }).startOf('week')
    const focused = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: monday,
      objectives: 'New goal',
    })
    // Planned when the class still had Back float; the curriculum has since dropped it.
    const older = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: monday.plus({ days: 2 }),
      objectives: 'New goal',
      skills: JSON.stringify([frontFloat.id, backFloat.id]),
    })
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('swimming_classes.show', { id: swimmingClass.id })}?lessonId=${focused.id}`
    )
    await page
      .getByRole('button', { name: `Edit ${older.date.toFormat('ccc d LLL yyyy')}` })
      .click()

    const dropped = page.getByRole('checkbox', { name: 'Back float' })
    await page.assertVisible(dropped)
    await page.assertChecked(dropped)
    await page.assertChecked(page.getByRole('checkbox', { name: 'Front float' }))
    await dropped.uncheck()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible(page.getByText('Lesson updated.'))

    await older.refresh()
    assert.deepEqual(JSON.parse(older.skills ?? '[]'), [frontFloat.id])
  })
})
