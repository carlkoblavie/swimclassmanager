import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import SchoolActivity from '#models/school_activity'
import SkillBankSkill from '#models/skill_bank_skill'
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

  test('adding a skill with the name of a removed skill names the removed skill', async ({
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
      name: 'Sculling drill',
      position: 1,
      isActive: false,
      createdByUserId: user.id,
    })

    await browserContext.loginAs(user)
    const page = await visit(route('skill_bank.index'))
    await page.getByRole('button', { name: 'New skill' }).click()
    await page.getByLabel('Skill name').fill('sculling drill')
    await page.getByRole('button', { name: 'Add skill' }).click()

    await page.assertVisible(
      'text=A removed skill called "Sculling drill" still uses this name. Choose a different name.'
    )

    const removed = await SkillBankSkill.query()
      .where('organisationId', school.organisationId)
      .where('name', 'Sculling drill')
      .firstOrFail()
    assert.notOk(removed.isActive)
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
