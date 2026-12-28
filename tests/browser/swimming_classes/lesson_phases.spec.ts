import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import LessonActivity from '#models/lesson_activity'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import { RoleName } from '#values/role'

async function activity(
  organisationId: number,
  categoryId: number,
  name: string,
  tags: { levelId?: number; levelStageId?: number; skillBankSkillIds?: number[] } = {}
) {
  const created = await SchoolActivity.create({
    organisationId,
    schoolActivityCategoryId: categoryId,
    levelId: tags.levelId ?? null,
    levelStageId: tags.levelStageId ?? null,
    name,
    focusArea: null,
    ledBy: LessonActivityLeader.INSTRUCTOR,
    description: `${name} description`,
    successCue: null,
    durationMinutes: 5,
    position: 1,
    isActive: true,
  })
  for (const skillBankSkillId of tags.skillBankSkillIds ?? []) {
    await db.table('school_activity_skill_bank_skills').insert({
      school_activity_id: created.id,
      skill_bank_skill_id: skillBankSkillId,
    })
  }
  return created
}

async function setupLesson() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const organisationId = school.organisationId
  const { term } = await seedSwimYear(school)
  const linked = await seedLinkedLevel(school)
  const curriculumClass = linked.curriculumClasses[0][0]
  const swimmingClass = await SwimmingClassFactory.merge({
    schoolId: school.id,
    termId: term.id,
    levelId: linked.level.id,
    levelStageId: linked.levelStages[0].id,
    curriculumClassId: curriculumClass.id,
    name: 'Breaststroke Breathing Timing',
  }).create()
  const lesson = await ClassLesson.create({
    swimmingClassId: swimmingClass.id,
    termId: term.id,
    date: DateTime.now().plus({ days: 14 }).startOf('day'),
    objectives: 'Incorporate breathing into the stroke.',
    durationMinutes: 45,
  })
  const breathing = await SchoolActivityCategory.create({
    organisationId,
    name: 'Breathing - Breaststroke',
    purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
    position: 1,
    isActive: true,
  })
  const timing = await SchoolActivityCategory.create({
    organisationId,
    name: 'Timing - Breaststroke',
    purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
    position: 2,
    isActive: true,
  })
  await activity(organisationId, breathing.id, 'See Saw')
  await activity(organisationId, breathing.id, 'Static air exchange (Breaststroke)')
  await activity(organisationId, timing.id, 'Pull-Pop-Shoot-Drop (with pull buoy)')
  await activity(organisationId, breathing.id, 'Progressive air exchange (Breaststroke)')

  return { manager, swimmingClass, lesson }
}

test.group('Lesson phases', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('activities are planned by phase and saved in phase order', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, swimmingClass, lesson } = await setupLesson()

    await browserContext.loginAs(manager)
    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))
    await page
      .getByRole('button', { name: /^Edit lesson / })
      .first()
      .click()

    const add = async (phase: string, name: string) => {
      await page
        .getByRole('button', { name: `Add to ${phase}` })
        .first()
        .click()
      await page.getByRole('button', { name: /^All bank \(/ }).click()
      await page.getByLabel('Search activity bank').fill(name)
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Add', exact: true })
        .first()
        .click()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
    // Main is filled first, but Starter and Introduction come first in the saved plan.
    await add('Main', 'Pull-Pop')
    await add('Starter', 'See Saw')
    await add('Introduction', 'Static air')
    await add('Main', 'Progressive')

    await page.assertVisible(page.getByTestId('lesson-phase-Main').getByText('Set 2'))
    await page.getByRole('button', { name: 'Save lesson' }).click()
    await page.getByText('Lesson updated.').waitFor()

    const rows = await LessonActivity.query().where('classLessonId', lesson.id).orderBy('position')
    assert.deepEqual(
      rows.map((row) => [row.phase, row.activityName]),
      [
        ['Starter', 'See Saw'],
        ['Introduction', 'Static air exchange (Breaststroke)'],
        ['Main', 'Pull-Pop-Shoot-Drop (with pull buoy)'],
        ['Main', 'Progressive air exchange (Breaststroke)'],
      ]
    )

    await page.goto(
      route('swimming_classes.show', { id: swimmingClass.id }, { qs: { lessonId: lesson.id } })
    )
    await page.assertVisible(page.getByText('Main (10 mins):'))
  })

  test('a school renames, adds and turns off phases, and lessons follow', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { manager, swimmingClass, lesson } = await setupLesson()
    await browserContext.loginAs(manager)

    // Plan one Main activity, so the rename has a lesson to reach.
    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))
    await page
      .getByRole('button', { name: /^Edit lesson / })
      .first()
      .click()
    await page.getByRole('button', { name: 'Add to Main' }).first().click()
    await page.getByRole('button', { name: /^All bank \(/ }).click()
    await page.getByLabel('Search activity bank').fill('See Saw')
    await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).first().click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Save lesson' }).click()
    await page.getByText('Lesson updated.').waitFor()

    await page.goto(route('swim_years.index'))
    const main = page.getByTestId('lesson-phase-setting-Main')
    await main.getByLabel('Phase name Main').fill('Core')
    await main.getByRole('button', { name: 'Save' }).click()
    await page.getByText('Lesson phase saved.').waitFor()

    const plenary = page.getByTestId('lesson-phase-setting-Plenary')
    await plenary.getByRole('switch', { name: 'Plenary on' }).uncheck({ force: true })
    await plenary.getByRole('button', { name: 'Save' }).click()
    await page.getByText('Lesson phase saved.').last().waitFor()
    await page.waitForTimeout(500)

    await page.getByLabel('Add lesson phase').fill('Cool-down')
    await page.getByRole('button', { name: 'Add phase' }).click()
    await page.getByText('Lesson phase added.').waitFor()

    const [activity] = await LessonActivity.query().where('classLessonId', lesson.id)
    assert.equal(activity.phase, 'Core')

    await page.goto(route('swimming_classes.show', { id: swimmingClass.id }))
    await page
      .getByRole('button', { name: /^Edit lesson / })
      .first()
      .click()
    await page.assertVisible(page.getByRole('button', { name: 'Add to Core' }))
    await page.assertVisible(page.getByRole('button', { name: 'Add to Cool-down' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Add to Plenary' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Add to Main' }))
    await page.assertVisible(page.getByTestId('lesson-phase-Core').getByText('See Saw'))
  })
})
