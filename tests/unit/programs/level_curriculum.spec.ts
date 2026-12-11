import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { LevelFactory } from '#database/factories/level_factory'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import LevelCurriculumService from '#services/level_curriculum_service'

async function makeCurriculum(
  organisationId: number,
  names: string[],
  status: 'draft' | 'published' = 'published',
  name = 'Watersmart'
) {
  const curriculum = await Curriculum.create({ organisationId, name, status })
  for (const [index, stageName] of names.entries()) {
    await CurriculumStage.create({
      curriculumId: curriculum.id,
      name: stageName,
      position: index + 1,
    })
  }
  return curriculum
}

async function levelIn(organisationId: number) {
  const level = await LevelFactory.create()
  await level.load('program')
  level.program.organisationId = organisationId
  await level.program.save()
  return level
}

async function messageOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e) => e
  )
  return error?.message as string | undefined
}

test.group('LevelCurriculumService', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  const service = new LevelCurriculumService()

  test('links a published curriculum of the programs organisation', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B', 'C', 'D'])
    const level = await levelIn(org.id)

    await service.link(level, curriculum.id, 2)

    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.curriculumId, curriculum.id)
    assert.equal(fresh.stageCount, 2)
  })

  test('refuses a draft curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B'], 'draft')
    const level = await levelIn(org.id)

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      'Publish this curriculum before a Level can use it.'
    )
  })

  test("refuses another organisation's curriculum", async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(other.id, ['A', 'B'])
    const level = await levelIn(org.id)

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      'Choose a curriculum from this organisation.'
    )
  })

  test('refuses a stage count of 0 or more than the curriculum has', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B', 'C', 'D'])
    const level = await levelIn(org.id)

    for (const count of [0, 5, null]) {
      assert.equal(
        await messageOf(service.link(level, curriculum.id, count)),
        'Choose between 1 and 4 stages.'
      )
    }
  })

  test("refuses when the level's stages do not match the curriculum", async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Swimmer', 'Racer'])
    const level = await levelIn(org.id)
    await LevelStage.create({ levelId: level.id, code: 'S1', name: 'Starter', position: 1 })
    await LevelStage.create({ levelId: level.id, code: 'S2', name: 'Improver', position: 2 })

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 2)),
      "This Level's stages (Starter, Improver) don't match Watersmart stages 1–2 (Starter, Swimmer)."
    )
    assert.equal(
      await messageOf(service.link(level, curriculum.id, 3)),
      "This Level's stages (Starter, Improver) don't match Watersmart stages 1–3 (Starter, Swimmer, Racer)."
    )
  })

  test('allows level stages that match by name, trimmed and ignoring case', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Swimmer', 'Racer'])
    const level = await levelIn(org.id)
    await LevelStage.create({ levelId: level.id, code: 'S1', name: ' starter ', position: 1 })
    await LevelStage.create({ levelId: level.id, code: 'S2', name: 'SWIMMER', position: 2 })

    await service.link(level, curriculum.id, 2)
    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.stageCount, 2)
  })

  test('allows a level with no level stages', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B'])
    const level = await levelIn(org.id)

    await service.link(level, curriculum.id, 2)
    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.curriculumId, curriculum.id)
  })

  test('unlinks with a null curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)

    await service.link(level, null, null)

    const fresh = await Level.findOrFail(level.id)
    assert.isNull(fresh.curriculumId)
    assert.isNull(fresh.stageCount)
  })

  test('levelsUsing and coveredStageCount report the levels that use a curriculum', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B', 'C', 'D'])
    const full = await levelIn(org.id)
    const half = await levelIn(org.id)
    await levelIn(org.id)
    await service.link(full, curriculum.id, 4)
    await service.link(half, curriculum.id, 2)

    const levels = await service.levelsUsing(curriculum.id)
    assert.sameMembers(
      levels.map((level) => level.id),
      [full.id, half.id]
    )
    assert.isTrue(levels.every((level) => level.program !== undefined))
    assert.equal(await service.coveredStageCount(curriculum.id), 4)

    const unused = await makeCurriculum(org.id, ['A'], 'published', 'Unused')
    assert.equal(await service.coveredStageCount(unused.id), 0)
  })
})
