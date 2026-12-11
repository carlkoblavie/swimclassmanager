import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SkillBankSkill from '#models/skill_bank_skill'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function skill(organisationId: number, name: string) {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'custom',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name,
    description: null,
    passCriteria: null,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
}

test.group('Curriculum stat totals', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('shared skills count once, goals sum, unplaced classes are excluded', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const make = (name: string) =>
      CurriculumClass.create({ organisationId: organisation.id, name, durationMinutes: 30 })
    const one = await make('One')
    const two = await make('Two')
    const unplaced = await make('Unplaced')
    const curriculum = await Curriculum.create({ organisationId: organisation.id, name: 'LTS' })
    const stage = await CurriculumStage.create({
      curriculumId: curriculum.id,
      name: 'Stage',
      position: 1,
    })
    for (const [index, entry] of [one, two].entries()) {
      await CurriculumStageClass.create({
        curriculumId: curriculum.id,
        curriculumStageId: stage.id,
        curriculumClassId: entry.id,
        position: index + 1,
      })
    }

    const shared = await skill(organisation.id, 'Shared')
    const own = await skill(organisation.id, 'Only two')
    const elsewhere = await skill(organisation.id, 'Only unplaced')
    for (const [entry, bankSkill] of [
      [one, shared],
      [two, shared],
      [two, own],
      [unplaced, elsewhere],
    ] as const) {
      await CurriculumClassSkill.create({
        curriculumClassId: entry.id,
        skillBankSkillId: bankSkill.id,
      })
    }
    for (const [entry, count] of [
      [one, 2],
      [two, 1],
      [unplaced, 4],
    ] as const) {
      for (let position = 1; position <= count; position++) {
        await CurriculumClassGoal.create({
          curriculumClassId: entry.id,
          text: `Goal ${position}`,
          position,
        })
      }
    }

    assert.deepEqual(await new CurriculumOutlineService().totalsFor(curriculum.id), {
      skills: 2,
      goals: 3,
    })
  })
})

test.group('Curriculum side tree order', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('curricula are in their chosen order, new ones last, not by name', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    for (const name of ['Watersmart', 'Elementary', 'Intermediate']) {
      await Curriculum.create({ organisationId: organisation.id, name })
    }
    // Another organisation's curricula are numbered on their own.
    const foreign = await Curriculum.create({ organisationId: other.id, name: 'Adults' })
    assert.equal(foreign.position, 1)

    const outline = new CurriculumOutlineService()
    let tree = await outline.treeFor(organisation.id)
    assert.deepEqual(
      tree.map((node) => node.name),
      ['Watersmart', 'Elementary', 'Intermediate']
    )

    await Curriculum.query().where('name', 'Intermediate').update({ position: 0 })
    tree = await outline.treeFor(organisation.id)
    assert.equal(tree[0].name, 'Intermediate')
  })
})
