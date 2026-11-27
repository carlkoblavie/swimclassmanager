import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import CurriculumSkillLinksService from '#services/curriculum_skill_links_service'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function skill(organisationId: number | null, name: string) {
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

let made = 0

async function classAndStage(organisationId: number) {
  made += 1
  const curriculum = await Curriculum.create({ organisationId, name: `Learn to Swim ${made}` })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Water entry',
    position: 1,
  })
  const curriculumClass = await CurriculumClass.create({
    organisationId,
    name: `Floating ${made}`,
    durationMinutes: 30,
  })
  return { stage, curriculumClass }
}

async function link(classId: number, stageId: number, skillIds: number[]): Promise<void> {
  for (const [index, skillBankSkillId] of skillIds.entries()) {
    await CurriculumClassSkill.create({ curriculumClassId: classId, skillBankSkillId })
    await CurriculumStageSkill.create({
      curriculumStageId: stageId,
      skillBankSkillId,
      position: index + 1,
    })
  }
}

async function stageSkills(stageId: number) {
  const rows = await CurriculumStageSkill.query()
    .where('curriculumStageId', stageId)
    .orderBy('position')
  return rows.map((row) => [row.skillBankSkillId, row.position])
}

async function classSkills(classId: number) {
  const rows = await CurriculumClassSkill.query()
    .where('curriculumClassId', classId)
    .orderBy('skillBankSkillId')
  return rows.map((row) => row.skillBankSkillId)
}

test.group('Curriculum skill links follow the Skill Bank', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('repoint moves links without duplicating a pair, and only in the organisation', async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const global = await skill(null, 'Front float')
    const override = await skill(organisation.id, 'Starfish float')
    const bubbles = await skill(organisation.id, 'Bubbles')
    const service = await app.container.make(CurriculumSkillLinksService)

    // Already has the override: the global link is dropped, not duplicated.
    const a = await classAndStage(organisation.id)
    await link(a.curriculumClass.id, a.stage.id, [global.id, bubbles.id, override.id])
    // Only the global skill: it is moved onto the override.
    const b = await classAndStage(organisation.id)
    await link(b.curriculumClass.id, b.stage.id, [global.id])
    // Another organisation keeps the global skill.
    const foreign = await classAndStage(other.id)
    await link(foreign.curriculumClass.id, foreign.stage.id, [global.id])

    await service.repoint(organisation.id, global.id, override.id)

    assert.deepEqual(
      await classSkills(a.curriculumClass.id),
      [override.id, bubbles.id].sort((x, y) => x - y)
    )
    assert.deepEqual(await stageSkills(a.stage.id), [
      [bubbles.id, 1],
      [override.id, 2],
    ])
    assert.deepEqual(await classSkills(b.curriculumClass.id), [override.id])
    assert.deepEqual(await stageSkills(b.stage.id), [[override.id, 1]])
    assert.deepEqual(await classSkills(foreign.curriculumClass.id), [global.id])
    assert.deepEqual(await stageSkills(foreign.stage.id), [[global.id, 1]])
  })

  test('remove drops the skill from classes and stages, closing stage gaps', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const global = await skill(null, 'Front float')
    const bubbles = await skill(organisation.id, 'Bubbles')
    const service = await app.container.make(CurriculumSkillLinksService)

    const own = await classAndStage(organisation.id)
    await link(own.curriculumClass.id, own.stage.id, [global.id, bubbles.id])
    const foreign = await classAndStage(other.id)
    await link(foreign.curriculumClass.id, foreign.stage.id, [global.id])

    await service.remove(organisation.id, global.id)

    assert.deepEqual(await classSkills(own.curriculumClass.id), [bubbles.id])
    assert.deepEqual(await stageSkills(own.stage.id), [[bubbles.id, 1]])
    assert.deepEqual(await classSkills(foreign.curriculumClass.id), [global.id])
    assert.deepEqual(await stageSkills(foreign.stage.id), [[global.id, 1]])
  })
})
