import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import SchoolSkillBankFamily from '#models/school_skill_bank_family'
import SkillBankSkill from '#models/skill_bank_skill'
import SkillBankFamilyService from '#services/skill_bank_family_service'
import SkillBankReplaceService from '#services/skill_bank_replace_service'
import SkillBankService from '#services/skill_bank_service'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function ownSkill(organisationId: number, name: string) {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'school',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.PROPULSION,
    name,
    description: null,
    passCriteria: null,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
}

const ROWS = [
  {
    family: 'Water Comfort, Adaptation & Confidence',
    concept: 'Confidence - Exit',
    name: 'Exit',
    passCriteria: 'Exits safely',
    description: null,
  },
  {
    family: 'Propulsion',
    concept: 'Arm work - Front Crawl',
    name: 'Exit',
    description: 'Arm exit',
  },
  { family: 'Body Position', concept: 'Streamline', name: 'Whole body line' },
  { family: 'Propulsion', concept: 'Leg work - Front Crawl', name: 'Kicks to keep' },
]

test.group('Skill bank replace', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('replaces families and skills, unlinking the old skills', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const bank = new SkillBankService()
    const families = new SkillBankFamilyService()
    await bank.ensureDefaults()
    await families.ensureDefaults(org.id)

    const old = await ownSkill(org.id, 'Old skill')
    const reused = await ownSkill(org.id, 'Kicks to keep')
    const globalSkill = await SkillBankSkill.query().whereNull('organisationId').firstOrFail()

    const curriculum = await Curriculum.create({ organisationId: org.id, name: 'Learn to Swim' })
    const stage = await CurriculumStage.create({
      curriculumId: curriculum.id,
      name: 'Stage 1',
      position: 1,
    })
    const curriculumClass = await CurriculumClass.create({
      organisationId: org.id,
      name: 'Class 1',
      durationMinutes: 30,
    })
    for (const [index, skill] of [old, reused, globalSkill].entries()) {
      await CurriculumStageSkill.create({
        curriculumStageId: stage.id,
        skillBankSkillId: skill.id,
        position: index + 1,
      })
      await CurriculumClassSkill.create({
        curriculumClassId: curriculumClass.id,
        skillBankSkillId: skill.id,
      })
    }

    const service = await app.container.make(SkillBankReplaceService)
    const summary = await service.replace(org.id, ROWS)

    assert.deepEqual(summary.renamed, [{ from: 'Exit', to: 'Exit (Front Crawl)' }])
    assert.equal(summary.skillsReused, 1)
    assert.equal(summary.skillsAdded, 3)

    const visibleFamilies = await families.forOrganisation(org.id)
    assert.deepEqual(
      visibleFamilies.map((family) => family.displayName),
      ['Water Comfort, Adaptation & Confidence', 'Propulsion', 'Body Position']
    )

    const visible = await bank.forOrganisation(org.id)
    assert.sameMembers(
      visible.map((skill) => skill.name),
      ['Exit', 'Exit (Front Crawl)', 'Whole body line', 'Kicks to keep']
    )
    const bodyLine = visible.find((skill) => skill.name === 'Whole body line')!
    assert.equal(bodyLine.family, 'body_position')
    assert.equal(bodyLine.concept, 'Streamline')
    const exit = visible.find((skill) => skill.name === 'Exit')!
    assert.equal(exit.passCriteria, 'Exits safely')
    assert.equal(visible.find((skill) => skill.name === 'Kicks to keep')!.id, reused.id)

    await old.refresh()
    assert.isNotOk(old.isActive)
    assert.lengthOf(await CurriculumStageSkill.query().where('curriculumStageId', stage.id), 0)
    assert.lengthOf(
      await CurriculumClassSkill.query().where('curriculumClassId', curriculumClass.id),
      0
    )

    const hiddenFamilies = await SchoolSkillBankFamily.query()
      .where('organisationId', org.id)
      .where('isActive', false)
    assert.sameMembers(
      hiddenFamilies.map((family) => family.familyKey),
      [
        SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
        SkillBankFamilyKey.WATER_SAFETY_SURVIVAL,
        SkillBankFamilyKey.STROKE_TECHNIQUE,
      ]
    )
  })

  test('leaves other organisations alone', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const otherOrg = await OrganisationFactory.create()
    const bank = new SkillBankService()
    await bank.ensureDefaults()
    await ownSkill(otherOrg.id, 'Other school skill')

    const service = await app.container.make(SkillBankReplaceService)
    await service.replace(org.id, ROWS)

    const otherSkills = await bank.forOrganisation(otherOrg.id)
    const otherNames = otherSkills.map((skill) => skill.name)
    assert.include(otherNames, 'Other school skill')
    assert.include(otherNames, 'Flutter kick')
  })
})
