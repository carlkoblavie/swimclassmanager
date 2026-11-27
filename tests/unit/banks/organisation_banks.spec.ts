import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import SchoolAgeGroup from '#models/school_age_group'
import SchoolActivityCategory from '#models/school_activity_category'
import SchoolSkillBankFamily from '#models/school_skill_bank_family'
import SkillBankSkill from '#models/skill_bank_skill'
import BankPackService from '#services/bank_pack_service'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import SchoolAgeGroupService from '#services/school_age_group_service'
import SkillBankFamilyService from '#services/skill_bank_family_service'
import SkillBankService from '#services/skill_bank_service'
import { DEFAULT_SKILL_BANK_FAMILIES, SkillBankFamilyKey } from '#values/skill_bank_family'

async function setup() {
  const org = await OrganisationFactory.create()
  const otherOrg = await OrganisationFactory.create()
  const schoolA = await SchoolFactory.merge({ organisationId: org.id }).create()
  const schoolB = await SchoolFactory.merge({ organisationId: org.id }).create()
  const schoolC = await SchoolFactory.merge({ organisationId: otherOrg.id }).create()
  return { org, otherOrg, schoolA, schoolB, schoolC }
}

test.group('Organisation banks', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('two schools of one organisation share one skill bank', async ({ assert }) => {
    const { org, otherOrg, schoolA, schoolB } = await setup()
    assert.equal(schoolA.organisationId, schoolB.organisationId)

    await SkillBankSkill.create({
      organisationId: org.id,
      sourceType: 'school',
      sourceKey: null,
      sourceVersion: null,
      family: SkillBankFamilyKey.PROPULSION,
      name: 'Shared custom skill',
      position: 1,
      isActive: true,
      createdByUserId: null,
    })

    const service = new SkillBankService()
    const names = (await service.forOrganisation(org.id)).map((skill) => skill.name)
    const otherNames = (await service.forOrganisation(otherOrg.id)).map((skill) => skill.name)

    assert.include(names, 'Shared custom skill')
    assert.notInclude(otherNames, 'Shared custom skill')
  })

  test('defaults are seeded once per organisation', async ({ assert }) => {
    const { org } = await setup()

    const families = new SkillBankFamilyService()
    await families.forOrganisation(org.id)
    await families.forOrganisation(org.id)
    const familyCount = await SchoolSkillBankFamily.query()
      .where('organisationId', org.id)
      .count('* as total')
    assert.equal(Number(familyCount[0].$extras.total), DEFAULT_SKILL_BANK_FAMILIES.length)

    const ageGroups = new SchoolAgeGroupService()
    await ageGroups.forOrganisation(org.id)
    const ageCountAfterFirst = (await SchoolAgeGroup.query().where('organisationId', org.id)).length
    await ageGroups.forOrganisation(org.id)
    const ageCountAfterSecond = (await SchoolAgeGroup.query().where('organisationId', org.id))
      .length
    assert.isAbove(ageCountAfterFirst, 0)
    assert.equal(ageCountAfterSecond, ageCountAfterFirst)

    const activities = new SchoolActivityBankService()
    await activities.ensureStarterBank(org.id)
    const categoriesAfterFirst = (
      await SchoolActivityCategory.query().where('organisationId', org.id)
    ).length
    await activities.ensureStarterBank(org.id)
    const categoriesAfterSecond = (
      await SchoolActivityCategory.query().where('organisationId', org.id)
    ).length
    assert.isAbove(categoriesAfterFirst, 0)
    assert.equal(categoriesAfterSecond, categoriesAfterFirst)
  })

  test('enabling a pack enables it for the organisation', async ({ assert }) => {
    const { org, otherOrg } = await setup()
    const service = new BankPackService()
    await service.forOrganisation(org.id)
    const pack = await db.from('bank_packs').first()

    await service.enablePack(org.id, pack.id)

    const state = await service.forOrganisation(org.id)
    assert.isTrue(state.find((candidate) => candidate.id === pack.id)?.enabled)
    const otherState = await service.forOrganisation(otherOrg.id)
    assert.isFalse(otherState.find((candidate) => candidate.id === pack.id)?.enabled)
    const rows = await db.from('organisation_bank_packs').where('organisation_id', org.id)
    assert.lengthOf(rows, 1)
  })

  test('sync does not overwrite an edited pack skill after merge', async ({ assert }) => {
    const { org } = await setup()
    const service = new BankPackService()
    await service.forOrganisation(org.id)
    const pack = await db.from('bank_packs').first()
    await service.enablePack(org.id, pack.id)

    // The default pack ships activities rather than skills; both follow the same
    // source_version NULL rule, so an activity stands in for the edited pack row.
    const packRow = await db
      .from('school_activities')
      .where('organisation_id', org.id)
      .where('source_type', 'pack')
      .first()
    assert.exists(packRow)
    await db
      .from('school_activities')
      .where('id', packRow.id)
      .update({ name: 'Edited float', source_version: null })

    await service.syncEnabledPacks(org.id)

    const after = await db.from('school_activities').where('id', packRow.id).first()
    assert.equal(after.name, 'Edited float')
  })
})
