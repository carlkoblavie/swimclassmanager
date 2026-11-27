import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SkillBankSkill from '#models/skill_bank_skill'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumPrerequisiteService from '#services/curriculum_prerequisite_service'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

function service() {
  return new CurriculumPrerequisiteService(new CurriculumOutlineService())
}

async function library(organisationId: number, names: string[]) {
  const classes: CurriculumClass[] = []
  for (const name of names) {
    classes.push(await CurriculumClass.create({ organisationId, name, durationMinutes: 30 }))
  }
  return classes
}

async function giveSkill(curriculumClass: CurriculumClass) {
  const skill = await SkillBankSkill.create({
    organisationId: curriculumClass.organisationId,
    sourceType: 'custom',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name: `Skill for ${curriculumClass.name}`,
    description: null,
    passCriteria: null,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
  await CurriculumClassSkill.create({
    curriculumClassId: curriculumClass.id,
    skillBankSkillId: skill.id,
  })
}

async function place(curriculum: Curriculum, classes: CurriculumClass[]) {
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Stage',
    position: 1,
  })
  let position = 1
  for (const curriculumClass of classes) {
    await CurriculumStageClass.create({
      curriculumId: curriculum.id,
      curriculumStageId: stage.id,
      curriculumClassId: curriculumClass.id,
      position: position++,
    })
  }
}

async function requires(curriculumClass: CurriculumClass, prerequisite: CurriculumClass) {
  await CurriculumClassPrerequisite.create({
    curriculumClassId: curriculumClass.id,
    prerequisiteClassId: prerequisite.id,
  })
}

test.group('Curriculum prerequisites', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('wouldCreateCycle detects direct, indirect and self loops', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const [a, b, c, d] = await library(org.id, ['A', 'B', 'C', 'D'])

    await requires(a, b)
    assert.isTrue(await service().wouldCreateCycle(b.id, a.id))

    await requires(b, c)
    assert.isTrue(await service().wouldCreateCycle(c.id, a.id))
    assert.isTrue(await service().wouldCreateCycle(a.id, a.id))

    assert.isFalse(await service().wouldCreateCycle(d.id, a.id))
    assert.isFalse(await service().wouldCreateCycle(a.id, c.id))
  })

  test('warningsFor reports prerequisites placed later', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await Curriculum.create({ organisationId: org.id, name: 'Swim' })
    const [first, second] = await library(org.id, ['First', 'Second'])
    await giveSkill(first)
    await giveSkill(second)
    await place(curriculum, [first, second])
    await requires(first, second)

    const warnings = await service().warningsFor(curriculum.id)
    assert.lengthOf(warnings, 1)
    assert.equal(warnings[0].reason, 'placed_later')
    assert.equal(warnings[0].code, '1.1')
    assert.equal(warnings[0].className, 'First')
    assert.equal(warnings[0].prerequisiteName, 'Second')
  })

  test('warningsFor reports prerequisites missing from the curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await Curriculum.create({ organisationId: org.id, name: 'Swim' })
    const [placed, elsewhere] = await library(org.id, ['Placed', 'Elsewhere'])
    await giveSkill(placed)
    await place(curriculum, [placed])
    await requires(placed, elsewhere)

    const warnings = await service().warningsFor(curriculum.id)
    assert.lengthOf(warnings, 1)
    assert.equal(warnings[0].reason, 'missing')
    assert.equal(warnings[0].prerequisiteName, 'Elsewhere')
  })

  test('warningsFor reports a placed class with no skills', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await Curriculum.create({ organisationId: org.id, name: 'Swim' })
    const [bare] = await library(org.id, ['Bare'])
    await place(curriculum, [bare])

    const warnings = await service().warningsFor(curriculum.id)
    assert.lengthOf(warnings, 1)
    assert.equal(warnings[0].reason, 'no_skills')
    assert.isNull(warnings[0].prerequisiteName)
    assert.equal(warnings[0].className, 'Bare')
  })

  test('warningsFor is empty when the order is right and every class has skills', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await Curriculum.create({ organisationId: org.id, name: 'Swim' })
    const [first, second] = await library(org.id, ['First', 'Second'])
    await giveSkill(first)
    await giveSkill(second)
    await place(curriculum, [first, second])
    await requires(second, first)

    assert.deepEqual(await service().warningsFor(curriculum.id), [])
  })
})
