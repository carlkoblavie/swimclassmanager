import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { LevelFactory } from '#database/factories/level_factory'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import LevelCurriculumLinker from '#services/level_curriculum_linker'

const STAGES = ['Splash', 'Float', 'Kick', 'Glide']

async function makeCurriculum(
  organisationId: number,
  name: string,
  status: 'draft' | 'published' = 'published'
) {
  const curriculum = await Curriculum.create({ organisationId, name, status })
  for (const [index, stageName] of STAGES.entries()) {
    await CurriculumStage.create({
      curriculumId: curriculum.id,
      name: stageName,
      position: index + 1,
    })
  }
  return curriculum
}

async function makeLevel(organisationId: number, name: string, stageNames: string[]) {
  const level = await LevelFactory.merge({ name }).create()
  await level.load('program')
  level.program.organisationId = organisationId
  await level.program.save()
  for (const [index, stageName] of stageNames.entries()) {
    await LevelStage.create({
      levelId: level.id,
      code: `S${level.id}-${index + 1}`,
      name: stageName,
      position: index + 1,
    })
  }
  return level
}

async function setup() {
  const org = await OrganisationFactory.create()
  const watersmart = await makeCurriculum(org.id, 'Watersmart')
  await makeCurriculum(org.id, 'Elementary', 'draft')
  const full = await makeLevel(org.id, 'Watersmart - Gaia Full', STAGES)
  const half = await makeLevel(org.id, 'Watersmart - Gaia Half', STAGES.slice(0, 2))
  const elementary = await makeLevel(org.id, 'Elementary - Gaia Full', STAGES)
  const fundamentals = await makeLevel(org.id, 'FUNdamentals', [])
  return { org, watersmart, full, half, elementary, fundamentals }
}

test.group('LevelCurriculumLinker', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  const linker = new LevelCurriculumLinker()

  test('a dry run reports what it would link and writes nothing', async ({ assert }) => {
    const { org, full } = await setup()
    const before = await Level.findOrFail(full.id)
    await db.from('levels').where('id', full.id).update({ updated_at: '2020-01-01 00:00:00' })
    const stamped = await Level.findOrFail(full.id)
    before.updatedAt = stamped.updatedAt

    const report = await linker.run(org.id, { dryRun: true })

    assert.deepEqual(report.linked, [
      'Watersmart - Gaia Full → Watersmart, stages 1–4',
      'Watersmart - Gaia Half → Watersmart, stages 1–2',
    ])
    const fresh = await Level.findOrFail(full.id)
    assert.isNull(fresh.curriculumId)
    assert.equal(fresh.updatedAt?.toMillis(), before.updatedAt?.toMillis())
    assert.lengthOf(await Level.query().whereNotNull('curriculumId'), 0)
  })

  test('links Levels by name and skips the rest with a reason', async ({ assert }) => {
    const { org, watersmart, full, half } = await setup()

    const report = await linker.run(org.id, { dryRun: false })

    const freshFull = await Level.findOrFail(full.id)
    const freshHalf = await Level.findOrFail(half.id)
    assert.equal(freshFull.curriculumId, watersmart.id)
    assert.equal(freshFull.stageCount, 4)
    assert.equal(freshHalf.stageCount, 2)
    assert.deepEqual(report.skipped, [
      { level: 'Elementary - Gaia Full', reason: 'Elementary is not published' },
      { level: 'FUNdamentals', reason: 'No curriculum named FUNdamentals' },
    ])
    assert.deepEqual(report.alreadyLinked, [])
  })

  test('a second run reports already linked and changes nothing', async ({ assert }) => {
    const { org } = await setup()
    await linker.run(org.id, { dryRun: false })

    const report = await linker.run(org.id, { dryRun: false })

    assert.deepEqual(report.linked, [])
    assert.deepEqual(report.alreadyLinked, [
      'Watersmart - Gaia Full → Watersmart, stages 1–4',
      'Watersmart - Gaia Half → Watersmart, stages 1–2',
    ])
  })

  test('skips a Level whose stages do not match, without throwing', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await makeCurriculum(org.id, 'Watersmart')
    await makeLevel(org.id, 'Watersmart - Gaia Half', ['Other', 'Stages'])

    const report = await linker.run(org.id, { dryRun: false })

    assert.deepEqual(report.linked, [])
    assert.lengthOf(report.skipped, 1)
    assert.include(report.skipped[0].reason, "don't match Watersmart stages 1–2")
  })

  test('does not rename or delete stages of a level that does not match', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await makeCurriculum(org.id, 'Watersmart')
    const level = await makeLevel(org.id, 'Watersmart - Gaia Half', ['Other'])

    const report = await linker.run(org.id, { dryRun: false })

    assert.lengthOf(report.skipped, 1)
    assert.include(report.skipped[0].reason, "don't match Watersmart stages 1")
    const stages = await LevelStage.query().where('levelId', level.id)
    assert.deepEqual(
      stages.map((s) => s.name),
      ['Other']
    )
  })

  test('skips a Level with no stages of its own when its curriculum exists', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await makeCurriculum(org.id, 'Watersmart')
    await makeLevel(org.id, 'Watersmart - Gaia Full', [])

    const report = await linker.run(org.id, { dryRun: false })

    assert.deepEqual(report.skipped, [
      { level: 'Watersmart - Gaia Full', reason: 'No Level stages to size it from' },
    ])
  })

  test('ignores Levels and curricula of other organisations', async ({ assert }) => {
    const { org } = await setup()
    const other = await OrganisationFactory.create()
    await makeLevel(other.id, 'Watersmart - Gaia Quarter', STAGES.slice(0, 1))

    const report = await linker.run(org.id, { dryRun: true })

    assert.notInclude(
      report.linked.join('|') + report.skipped.map((s) => s.level).join('|'),
      'Quarter'
    )
  })

  test('names a single stage as "stage 1"', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await makeCurriculum(org.id, 'Watersmart')
    await makeLevel(org.id, 'Watersmart - Gaia Quarter', STAGES.slice(0, 1))

    const report = await linker.run(org.id, { dryRun: true })

    assert.deepEqual(report.linked, ['Watersmart - Gaia Quarter → Watersmart, stage 1'])
  })

  test('re-links a Level linked to another curriculum or stage count, as linked', async ({
    assert,
  }) => {
    const { org, watersmart, full, half } = await setup()
    const other = await makeCurriculum(org.id, 'Other')
    await Level.query().where('id', full.id).update({ curriculumId: other.id, stageCount: 1 })
    await Level.query().where('id', half.id).update({ curriculumId: watersmart.id, stageCount: 1 })

    const report = await linker.run(org.id, { dryRun: false })

    assert.deepEqual(report.linked, [
      'Watersmart - Gaia Full → Watersmart, stages 1–4 (was Other, stage 1)',
      'Watersmart - Gaia Half → Watersmart, stages 1–2 (was Watersmart, stage 1)',
    ])
    assert.deepEqual(report.alreadyLinked, [])
    const relinked = await Level.findOrFail(full.id)
    assert.equal(relinked.curriculumId, watersmart.id)
    const rehalf = await Level.findOrFail(half.id)
    assert.equal(rehalf.stageCount, 2)
  })

  test('a skip and a link in one real run both behave', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const watersmart = await makeCurriculum(org.id, 'Watersmart')
    const bad = await makeLevel(org.id, 'Watersmart - Gaia Half', ['Other', 'Stages'])
    const good = await makeLevel(org.id, 'Watersmart - Gaia Quarter', STAGES.slice(0, 1))

    const report = await linker.run(org.id, { dryRun: false })

    assert.deepEqual(report.linked, ['Watersmart - Gaia Quarter → Watersmart, stage 1'])
    assert.lengthOf(report.skipped, 1)
    const linked = await Level.findOrFail(good.id)
    assert.equal(linked.curriculumId, watersmart.id)
    const skipped = await Level.findOrFail(bad.id)
    assert.isNull(skipped.curriculumId)
  })
})
