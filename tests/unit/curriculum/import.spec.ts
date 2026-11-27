import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import type Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumImportService from '#services/curriculum_import_service'
import SkillBankSkill from '#models/skill_bank_skill'
import SkillBankService, { globalSkillOverrideSourceKey } from '#services/skill_bank_service'
import { seedProgramLevel } from '#tests/helpers'

function service() {
  return new CurriculumImportService(new SkillBankService())
}

/** Every row of the read-only Programs tables, to compare before and after an import. */
async function programRows() {
  const rows: Record<string, unknown[]> = {}
  for (const table of ['programs', 'levels', 'level_stages', 'level_stage_skills']) {
    rows[table] = await db.from(table).select('id', 'name', 'updated_at').orderBy('id')
  }
  return rows
}

async function stagesOf(curriculum: Curriculum) {
  return CurriculumStage.query()
    .where('curriculumId', curriculum.id)
    .orderBy('position')
    .preload('skills', (query) => query.orderBy('curriculum_stage_skills.position'))
}

test.group('Curriculum import from a Program Level', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('importLevel builds a draft curriculum of stages, stage skills and empty classes', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const { level } = await seedProgramLevel()
    const before = await programRows()

    const { curriculum, skippedSkills } = await service().importLevel(org.id, level.id)
    assert.equal(curriculum.name, 'Aquatic Program · Aquatic therapy')
    assert.equal(curriculum.organisationId, org.id)
    assert.equal(curriculum.status, 'draft')
    assert.deepEqual(skippedSkills, [])

    const stages = await stagesOf(curriculum)
    assert.deepEqual(
      stages.map((stage) => [stage.position, stage.name]),
      [
        [1, 'Water entry'],
        [2, 'Floating'],
      ]
    )

    // Stage skills are organisation bank skills (its own or a global one), in order.
    const bank = await new SkillBankService().forOrganisation(org.id)
    const visible = new Set(bank.map((skill) => skill.id))
    assert.deepEqual(
      stages[0].skills.map((skill) => skill.name),
      ['Bubbles', 'Front float']
    )
    assert.isTrue(stages[0].skills.every((skill) => visible.has(skill.id)))
    assert.deepEqual(
      stages[1].skills.map((skill) => skill.name),
      ['Star float']
    )

    const outline = await new CurriculumOutlineService().outline(curriculum.id)
    assert.deepEqual(
      outline.stages.map((stage) => stage.placements.map((entry) => [entry.code, entry.name])),
      [
        [
          ['1.1', 'Aquatic therapy · Water entry · Class 1'],
          ['1.2', 'Aquatic therapy · Water entry · Class 2'],
        ],
        [['2.1', 'Aquatic therapy · Floating · Class 1']],
      ]
    )

    const library = await CurriculumClass.query()
      .where('organisationId', org.id)
      .withCount('skills')
      .withCount('goals')
      .orderBy('name')
    assert.deepEqual(
      library.map((entry) => [
        entry.name,
        entry.durationMinutes,
        Number(entry.$extras.skills_count),
        Number(entry.$extras.goals_count),
      ]),
      [
        ['Aquatic therapy · Floating · Class 1', 30, 0, 0],
        ['Aquatic therapy · Water entry · Class 1', 30, 0, 0],
        ['Aquatic therapy · Water entry · Class 2', 30, 0, 0],
      ]
    )

    // A second import gets a numbered name and new classes with suffixed names.
    const { curriculum: second } = await service().importLevel(org.id, level.id)
    assert.equal(second.name, 'Aquatic Program · Aquatic therapy (2)')
    const secondOutline = await new CurriculumOutlineService().outline(second.id)
    const firstIds = outline.stages.flatMap((stage) => stage.placements.map((e) => e.classId))
    const secondPlacements = secondOutline.stages.flatMap((stage) => stage.placements)
    assert.deepEqual(
      secondPlacements.map((entry) => [entry.code, entry.name]),
      [
        ['1.1', 'Aquatic therapy · Water entry · Class 1 (2)'],
        ['1.2', 'Aquatic therapy · Water entry · Class 2 (2)'],
        ['2.1', 'Aquatic therapy · Floating · Class 1 (2)'],
      ]
    )
    assert.isTrue(secondPlacements.every((entry) => !firstIds.includes(entry.classId)))
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 6)
    const { curriculum: third } = await service().importLevel(org.id, level.id)
    assert.equal(third.name, 'Aquatic Program · Aquatic therapy (3)')
    assert.isNotNull(
      await CurriculumClass.findByName(org.id, 'Aquatic therapy · Floating · Class 1 (3)')
    )
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 9)

    // Another organisation gets its own bank skills and its own classes.
    const { curriculum: foreign } = await service().importLevel(other.id, level.id)
    assert.equal(foreign.name, 'Aquatic Program · Aquatic therapy')
    const foreignStages = await stagesOf(foreign)
    const bubbles = stages[0].skills[0]
    const foreignBubbles = foreignStages[0].skills[0]
    assert.equal(foreignBubbles.name, 'Bubbles')
    assert.notEqual(foreignBubbles.id, bubbles.id)
    assert.equal(foreignBubbles.organisationId, other.id)
    assert.isTrue(
      foreignStages
        .flatMap((stage) => stage.skills)
        .every((skill) => skill.organisationId === null || skill.organisationId === other.id)
    )
    const foreignLibrary = await CurriculumClass.query().where('organisationId', other.id)
    assert.deepEqual(foreignLibrary.map((entry) => entry.name).sort(), [
      'Aquatic therapy · Floating · Class 1',
      'Aquatic therapy · Water entry · Class 1',
      'Aquatic therapy · Water entry · Class 2',
    ])
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 9)

    // Programs, Levels, Stages and their skills are only read.
    assert.deepEqual(await programRows(), before)
  })

  test('imports never reuse a library class: a taken name gets a suffix', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const existing = await CurriculumClass.create({
      organisationId: org.id,
      name: 'aquatic THERAPY · Floating · Class 1',
      durationMinutes: 45,
    })
    // Two Level stages with one name, and a class count of 0 (taken as 1).
    const { level } = await seedProgramLevel([
      { name: 'Floating', classesCount: 1, skills: [] },
      { name: 'Floating', classesCount: 0, skills: [] },
    ])

    const { curriculum } = await service().importLevel(org.id, level.id)
    const outline = await new CurriculumOutlineService().outline(curriculum.id)
    assert.deepEqual(
      outline.stages.map((stage) => stage.placements.map((entry) => entry.name)),
      [['Aquatic therapy · Floating · Class 1 (2)'], ['Aquatic therapy · Floating · Class 1 (3)']]
    )
    assert.isTrue(
      outline.stages.every((stage) => stage.placements.every((e) => e.classId !== existing.id))
    )
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 3)
  })

  test('hidden or archived bank skills are skipped, not made stage skills', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const { level } = await seedProgramLevel()
    // The first import takes "Bubbles" into the bank; then it is archived.
    await service().importLevel(org.id, level.id)
    await SkillBankSkill.query()
      .where('organisationId', org.id)
      .where('name', 'Bubbles')
      .update({ isActive: false })
    // The global "Front float" is hidden from the organisation.
    const frontFloat = await SkillBankSkill.query()
      .whereNull('organisationId')
      .where('name', 'Front float')
      .firstOrFail()
    await SkillBankSkill.create({
      organisationId: org.id,
      sourceType: 'global',
      sourceKey: globalSkillOverrideSourceKey(frontFloat.id),
      sourceVersion: null,
      family: frontFloat.family,
      name: frontFloat.name,
      description: null,
      passCriteria: null,
      position: frontFloat.position,
      isActive: false,
      createdByUserId: null,
    })

    const { curriculum, skippedSkills } = await service().importLevel(org.id, level.id)
    assert.deepEqual(skippedSkills, ['Bubbles', 'Front float'])
    const stages = await stagesOf(curriculum)
    assert.deepEqual(
      stages.map((stage) => stage.skills.map((skill) => skill.name)),
      [[], ['Star float']]
    )
    assert.isTrue(stages.flatMap((stage) => stage.skills).every((skill) => skill.isActive))
  })
})
