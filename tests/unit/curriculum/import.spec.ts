import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import type Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumImportService from '#services/curriculum_import_service'
import SkillBankService from '#services/skill_bank_service'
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

    const curriculum = await service().importLevel(org.id, level.id)
    assert.equal(curriculum.name, 'Aquatic Program · Aquatic therapy')
    assert.equal(curriculum.organisationId, org.id)
    assert.equal(curriculum.status, 'draft')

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
          ['1.1', 'Water entry 1'],
          ['1.2', 'Water entry 2'],
        ],
        [['2.1', 'Floating']],
      ]
    )

    const library = await CurriculumClass.query()
      .where('organisationId', org.id)
      .withCount('skills')
      .withCount('goals')
      .withCount('lessons')
      .orderBy('name')
    assert.deepEqual(
      library.map((entry) => [
        entry.name,
        entry.durationMinutes,
        Number(entry.$extras.skills_count),
        Number(entry.$extras.goals_count),
        Number(entry.$extras.lessons_count),
      ]),
      [
        ['Floating', 30, 0, 0, 0],
        ['Water entry 1', 30, 0, 0, 0],
        ['Water entry 2', 30, 0, 0, 0],
      ]
    )

    // A second import gets a numbered name and reuses the library classes.
    const second = await service().importLevel(org.id, level.id)
    assert.equal(second.name, 'Aquatic Program · Aquatic therapy (2)')
    const third = await service().importLevel(org.id, level.id)
    assert.equal(third.name, 'Aquatic Program · Aquatic therapy (3)')
    const secondOutline = await new CurriculumOutlineService().outline(second.id)
    assert.deepEqual(
      secondOutline.stages.flatMap((stage) => stage.placements.map((entry) => entry.classId)),
      outline.stages.flatMap((stage) => stage.placements.map((entry) => entry.classId))
    )
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 3)

    // Another organisation gets its own bank skills and its own classes.
    const foreign = await service().importLevel(other.id, level.id)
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
    assert.lengthOf(foreignLibrary, 3)
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 3)

    // Programs, Levels, Stages and their skills are only read.
    assert.deepEqual(await programRows(), before)
  })

  test('a library class with the same name is placed rather than duplicated', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const existing = await CurriculumClass.create({
      organisationId: org.id,
      name: 'floating',
      durationMinutes: 45,
    })
    // Two Level stages with one name: the shared class is placed once only.
    const { level } = await seedProgramLevel([
      { name: 'Floating', classesCount: 1, skills: [] },
      { name: 'Floating', classesCount: 0, skills: [] },
    ])

    const curriculum = await service().importLevel(org.id, level.id)
    const outline = await new CurriculumOutlineService().outline(curriculum.id)
    assert.deepEqual(
      outline.stages.map((stage) => stage.placements.map((entry) => entry.classId)),
      [[existing.id], []]
    )
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 1)
  })
})
