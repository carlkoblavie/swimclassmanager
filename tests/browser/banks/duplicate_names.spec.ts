import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import SkillBankSkill from '#models/skill_bank_skill'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function seedAdministrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

test.group('Curriculum banks duplicate names', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('adding a skill whose name is already in the bank shows an error', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await seedAdministrator()
    await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'school',
      sourceKey: null,
      family: SkillBankFamilyKey.PROPULSION,
      name: 'Egg-beater kick',
      position: 1,
      isActive: true,
      createdByUserId: user.id,
    })

    await browserContext.loginAs(user)
    const page = await visit(route('skill_bank.index'))
    await page.getByRole('button', { name: 'New skill' }).click()
    await page.getByLabel('Skill name').fill('  EGG-BEATER kick ')
    await page.getByRole('button', { name: 'Add skill' }).click()

    await page.assertVisible('text=A skill called "Egg-beater kick" is already in the bank.')
    await page.assertVisible(page.getByRole('heading', { name: 'Skills bank' }))

    const matching = await SkillBankSkill.query()
      .where('organisationId', school.organisationId)
      .whereRaw('lower(name) = ?', ['egg-beater kick'])
    assert.lengthOf(matching, 1)
  })

  test('adding or renaming onto an archived skill prompts to unarchive it', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await seedAdministrator()
    const archived = await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'school',
      sourceKey: null,
      family: SkillBankFamilyKey.PROPULSION,
      name: 'Sculling drill',
      position: 1,
      isActive: false,
      createdByUserId: user.id,
    })
    await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'school',
      sourceKey: null,
      family: SkillBankFamilyKey.PROPULSION,
      name: 'Egg-beater kick',
      position: 2,
      isActive: true,
      createdByUserId: user.id,
    })

    await browserContext.loginAs(user)
    const page = await visit(route('skill_bank.index'))

    // Renaming onto the archived name asks first; cancelling changes nothing.
    await page.getByRole('button', { name: 'Edit Egg-beater kick' }).click()
    await page.getByLabel('Skill name').fill(' SCULLING drill')
    await page.getByRole('button', { name: 'Save skill' }).click()
    await page.assertVisible('text="Sculling drill" is archived.')
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click()
    assert.notOk((await SkillBankSkill.findOrFail(archived.id)).isActive)

    // Adding the archived name asks too, and unarchiving brings it back.
    await page.getByRole('button', { name: 'New skill' }).click()
    await page.getByLabel('Skill name').fill('Sculling drill')
    await page.getByRole('button', { name: 'Add skill' }).click()
    await page.getByRole('button', { name: 'Unarchive skill' }).click()
    await page.assertVisible('text="Sculling drill" is back in the bank.')
    await page.assertVisible(page.getByRole('button', { name: 'Edit Sculling drill' }))

    const matching = await SkillBankSkill.query()
      .where('organisationId', school.organisationId)
      .whereRaw('lower(name) = ?', ['sculling drill'])
    assert.lengthOf(matching, 1)
    assert.ok(matching[0].isActive)
    assert.equal((await SkillBankSkill.findByOrFail('name', 'Egg-beater kick')).isActive, true)
  })

  test('removing a skill deletes it when nothing uses it, and archives it otherwise', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await seedAdministrator()
    const skill = (name: string, position: number) =>
      SkillBankSkill.create({
        organisationId: school.organisationId,
        sourceType: 'school',
        sourceKey: null,
        family: SkillBankFamilyKey.PROPULSION,
        name,
        position,
        isActive: true,
        createdByUserId: user.id,
      })
    const unused = await skill('Sculling drill', 1)
    const used = await skill('Dolphin kick', 2)
    const category = await SchoolActivityCategory.create({
      organisationId: school.organisationId,
      name: 'Kicks',
      purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
      position: 99,
      isActive: true,
    })
    const activity = await SchoolActivity.create({
      organisationId: school.organisationId,
      schoolActivityCategoryId: category.id,
      levelId: null,
      levelStageId: null,
      name: 'Kick ladder',
      focusArea: null,
      ledBy: LessonActivityLeader.INSTRUCTOR,
      description: 'Kick ladder description',
      successCue: null,
      durationMinutes: 5,
      position: 1,
      isActive: true,
    })
    await db.table('school_activity_skill_bank_skills').insert({
      school_activity_id: activity.id,
      skill_bank_skill_id: used.id,
    })

    await browserContext.loginAs(user)
    const page = await visit(route('skill_bank.index'))
    await page.getByRole('button', { name: 'Remove Sculling drill' }).click()
    await page.assertVisible('text=Skill removed from the organisation bank.')
    await page.assertNotExists(page.getByRole('button', { name: 'Remove Dolphin kick' }))
    await page.getByRole('button', { name: 'Archive Dolphin kick' }).click()
    await page.assertVisible('text=Skill archived.')
    await page.getByRole('button', { name: 'Archived skills (1)' }).click()
    await page.assertVisible(page.getByTestId('archived-skills').getByText('Dolphin kick'))

    assert.isNull(await SkillBankSkill.find(unused.id))
    const hidden = await SkillBankSkill.findOrFail(used.id)
    assert.notOk(hidden.isActive)
  })

  test('adding an activity whose name is already in the bank shows an error', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school } = await seedAdministrator()

    await browserContext.loginAs(user)
    const page = await visit(route('activity_bank.index'))
    await page.getByRole('button', { name: 'New activity' }).click()
    await page.getByLabel('Activity name').fill('Egg-beater drill')
    await page.getByRole('button', { name: 'Add activity' }).click()
    await page.assertVisible('text=Activity added to the bank.')

    await page.getByRole('button', { name: 'New activity' }).click()
    await page.getByLabel('Activity name').fill(' egg-beater DRILL')
    await page.getByRole('button', { name: 'Add activity' }).click()
    await page.assertVisible('text=An activity called "Egg-beater drill" is already in the bank.')

    const matching = await SchoolActivity.query()
      .where('organisationId', school.organisationId)
      .whereRaw('lower(name) = ?', ['egg-beater drill'])
    assert.lengthOf(matching, 1)
  })
})
