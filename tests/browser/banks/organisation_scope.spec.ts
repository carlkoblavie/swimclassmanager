import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import dbService from '@adonisjs/lucid/services/db'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import LessonActivity from '#models/lesson_activity'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import SkillBankSkill from '#models/skill_bank_skill'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import {
  seedRoles,
  joinSchool,
  seedCurriculum,
  seedBankSkill,
  sendPageRequest,
} from '#tests/helpers'
import { RoleName } from '#values/role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

/**
 * One organisation with two schools (A and B), an administrator active in
 * each, and an administrator of a school in a different organisation.
 */
async function seedOrganisationWithTwoSchools() {
  const userA = await UserFactory.apply('completed').create()
  const schoolA = await SchoolFactory.merge({ createdByUserId: userA.id }).create()
  await joinSchool(userA, schoolA, RoleName.ADMINISTRATOR)

  const userB = await UserFactory.apply('completed').create()
  const schoolB = await SchoolFactory.merge({
    createdByUserId: userB.id,
    organisationId: schoolA.organisationId,
  }).create()
  await joinSchool(userB, schoolB, RoleName.ADMINISTRATOR)

  const userX = await UserFactory.apply('completed').create()
  const schoolX = await SchoolFactory.merge({ createdByUserId: userX.id }).create()
  await joinSchool(userX, schoolX, RoleName.ADMINISTRATOR)

  return { userA, schoolA, userB, schoolB, userX, schoolX }
}

test.group('Curriculum banks organisation scope', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a skill added in one school appears in every school of the organisation', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { userA, userB, userX } = await seedOrganisationWithTwoSchools()

    await browserContext.loginAs(userA)
    const pageA = await visit(route('skill_bank.index'))
    await pageA.getByRole('button', { name: 'New skill' }).click()
    await pageA.getByLabel('Skill name').fill('Egg-beater kick')
    await pageA.getByRole('button', { name: 'Add skill' }).click()
    await pageA.assertVisible('text=Skill added to the bank.')

    await browserContext.loginAs(userB)
    const pageB = await visit(route('skill_bank.index'))
    await pageB.assertVisible('text=Egg-beater kick')

    await browserContext.loginAs(userX)
    const pageX = await visit(route('skill_bank.index'))
    await pageX.assertVisible(pageX.getByRole('heading', { name: 'Skills bank' }))
    await pageX.assertNotExists('text=Egg-beater kick')
  })

  test('pack enablement is shared across the organisation', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { userA, userB } = await seedOrganisationWithTwoSchools()

    await browserContext.loginAs(userA)
    const pageA = await visit(route('bank_packs.index'))
    await pageA.getByRole('button', { name: 'Enable pack' }).click()
    await pageA.assertVisible('text=Bank pack enabled and synced.')

    await browserContext.loginAs(userB)
    const pageB = await visit(route('bank_packs.index'))
    await pageB.assertVisible('text=Enabled · syncing')
    await pageB.assertVisible(pageB.getByRole('button', { name: 'Sync now' }))
    await pageB.assertNotExists(pageB.getByRole('button', { name: 'Enable pack' }))
  })

  test('age groups are shared across the organisation', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { userA, userB } = await seedOrganisationWithTwoSchools()

    await browserContext.loginAs(userA)
    const pageA = await visit(route('swim_years.index'))
    await pageA.getByRole('button', { name: 'Add age group' }).click()
    await pageA.getByLabel('Age group name').fill('Teens')
    await pageA.getByLabel('Min age').fill('13')
    await pageA.getByRole('button', { name: 'Create age group' }).click()
    await pageA.assertVisible('text=Age group added.')

    await browserContext.loginAs(userB)
    const settingsB = await visit(route('swim_years.index'))
    await settingsB.assertVisible(settingsB.getByRole('button', { name: 'Edit age group Teens' }))

    const activitiesB = await visit(route('activity_bank.index'))
    await activitiesB.getByRole('button', { name: 'New activity' }).click()
    await activitiesB.getByPlaceholder('All ages if empty').click()
    await activitiesB.assertVisible(activitiesB.getByRole('option', { name: 'Teens' }))
  })

  test('deleting a skill removes its tags from every activity in the organisation', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { userA, userB, schoolA } = await seedOrganisationWithTwoSchools()

    await browserContext.loginAs(userA)
    const activitiesA = await visit(route('activity_bank.index'))
    await activitiesA.getByRole('button', { name: 'New activity' }).click()
    await activitiesA.getByLabel('Activity name').fill('Egg-beater drill')
    await activitiesA.getByRole('button', { name: 'Add activity' }).click()
    await activitiesA.assertVisible('text=Activity added to the bank.')

    const [skill, activity] = await Promise.all([
      dbService
        .from('skill_bank_skills')
        .whereNull('organisation_id')
        .where('source_type', 'global')
        .where('name', 'Front float')
        .first(),
      dbService
        .from('school_activities')
        .where('organisation_id', schoolA.organisationId)
        .where('name', 'Egg-beater drill')
        .first(),
    ])
    assert.exists(skill)
    assert.exists(activity)
    await dbService.table('school_activity_skill_bank_skills').insert({
      school_activity_id: activity!.id,
      skill_bank_skill_id: skill!.id,
    })

    await browserContext.loginAs(userB)
    const skillsB = await visit(route('skill_bank.index'))
    await skillsB.getByRole('button', { name: 'Remove Front float' }).click()
    await skillsB.assertVisible('text=Skill removed from the organisation bank.')

    const remainingTags = await dbService
      .from('school_activity_skill_bank_skills')
      .where('skill_bank_skill_id', skill!.id)
    assert.lengthOf(remainingTags, 0)
  })

  test('class page still lists its bank skill after the bank moved', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { userB, schoolB } = await seedOrganisationWithTwoSchools()
    const { level, stage, skill, activity } = await seedCurriculum({
      organisationId: schoolB.organisationId,
    })
    const bankSkill = await seedBankSkill(schoolB.organisationId, skill)
    // A bank-only name, so the page can only show it by reading the bank skill.
    bankSkill.name = 'Sculling on the back'
    await bankSkill.save()
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: schoolB.id,
      levelId: level.id,
      levelStageId: stage.id,
      name: 'Tuesday Splash',
    }).create()
    // The class reads its skills live from its curriculum class.
    const curriculumClass = await swimmingClass.related('curriculumClass').query().firstOrFail()
    await curriculumClass.related('skills').attach([bankSkill.id])
    const lesson = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.fromISO('2026-07-14'),
    })
    await LessonActivity.create({ classLessonId: lesson.id, levelStageActivityId: activity.id })

    await browserContext.loginAs(userB)
    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))

    await page.assertVisible(page.getByText('Tuesday Splash', { exact: true }).first())
    await page.assertVisible(page.getByText('Sculling on the back').first())
  })

  test('another organisation cannot change or delete this organisation’s bank rows', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { schoolA, userX } = await seedOrganisationWithTwoSchools()
    await new SchoolActivityBankService().ensureStarterBank(schoolA.organisationId)
    const skill = await SkillBankSkill.create({
      organisationId: schoolA.organisationId,
      sourceType: 'school',
      sourceKey: null,
      sourceVersion: null,
      family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
      name: 'Egg-beater kick',
      description: null,
      passCriteria: null,
      position: 1,
      isActive: true,
      createdByUserId: null,
    })
    const activity = await SchoolActivity.query()
      .where('organisationId', schoolA.organisationId)
      .orderBy('id')
      .firstOrFail()
    const activityName = activity.name

    await browserContext.loginAs(userX)
    const page = await visit(route('skill_bank.index'))

    const statuses = [
      await sendPageRequest(page, 'PUT', urlFor('skill_bank.update', { id: skill.id }), {
        familyKey: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
        name: 'Hijacked skill',
      }),
      await sendPageRequest(page, 'DELETE', urlFor('skill_bank.destroy', { id: skill.id })),
      await sendPageRequest(page, 'PUT', urlFor('activity_bank.update', { id: activity.id }), {
        schoolActivityCategoryId: activity.schoolActivityCategoryId,
        name: 'Hijacked activity',
        ledBy: 1,
      }),
      await sendPageRequest(page, 'DELETE', urlFor('activity_bank.destroy', { id: activity.id })),
    ]

    assert.deepEqual(statuses, [404, 404, 404, 404])
    await skill.refresh()
    await activity.refresh()
    assert.equal(skill.name, 'Egg-beater kick')
    assert.isTrue(Boolean(skill.isActive))
    assert.equal(activity.name, activityName)
    assert.isTrue(Boolean(activity.isActive))
  })

  test('an activity cannot be moved into another organisation’s category', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { schoolA, userA, schoolX } = await seedOrganisationWithTwoSchools()
    const bank = new SchoolActivityBankService()
    await bank.ensureStarterBank(schoolA.organisationId)
    await bank.ensureStarterBank(schoolX.organisationId)
    const activity = await SchoolActivity.query()
      .where('organisationId', schoolA.organisationId)
      .orderBy('id')
      .firstOrFail()
    const originalCategoryId = activity.schoolActivityCategoryId
    const otherCategory = await SchoolActivityCategory.query()
      .where('organisationId', schoolX.organisationId)
      .orderBy('id')
      .firstOrFail()

    await browserContext.loginAs(userA)
    const page = await visit(route('activity_bank.index'))
    await sendPageRequest(page, 'PUT', urlFor('activity_bank.update', { id: activity.id }), {
      schoolActivityCategoryId: otherCategory.id,
      name: activity.name,
      ledBy: activity.ledBy,
    })

    await activity.refresh()
    assert.equal(activity.schoolActivityCategoryId, originalCategoryId)
  })
})
