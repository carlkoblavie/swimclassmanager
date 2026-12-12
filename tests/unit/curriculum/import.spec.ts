import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import type Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumImportService, { curriculumNameFor } from '#services/curriculum_import_service'
import { SchoolFactory } from '#database/factories/school_factory'
import ClassSkill from '#models/class_skill'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import LevelStageSkill from '#models/level_stage_skill'
import SwimmingClass from '#models/swimming_class'
import SkillBankSkill from '#models/skill_bank_skill'
import SkillBankService, { globalSkillOverrideSourceKey } from '#services/skill_bank_service'
import { seedBankSkill, seedProgramLevel } from '#tests/helpers'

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
    const { level } = await seedProgramLevel(undefined, org.id)
    const before = await programRows()

    const { curriculum, skippedSkills } = await service().importLevel(org.id, level.id)
    assert.equal(curriculum.name, 'Aquatic therapy')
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
    assert.equal(second.name, 'Aquatic therapy (2)')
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
    assert.equal(third.name, 'Aquatic therapy (3)')
    assert.isNotNull(
      await CurriculumClass.findByName(org.id, 'Aquatic therapy · Floating · Class 1 (3)')
    )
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
    const { level } = await seedProgramLevel(
      [
        { name: 'Floating', classesCount: 1, skills: [] },
        { name: 'Floating', classesCount: 0, skills: [] },
      ],
      org.id
    )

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
    const { level } = await seedProgramLevel(undefined, org.id)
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

  test('curriculumNameFor drops the school and the Full, Half or Quarter version', ({ assert }) => {
    assert.equal(curriculumNameFor('Watersmart - Gaia Full'), 'Watersmart')
    assert.equal(curriculumNameFor('Elementary - Gaia Half'), 'Elementary')
    assert.equal(curriculumNameFor('Elementary - Gaia Quarter '), 'Elementary')
    assert.equal(curriculumNameFor('Intermediate'), 'Intermediate')
    assert.equal(curriculumNameFor('Starter Full'), 'Starter')
    // Without a version word nothing is cut.
    assert.equal(
      curriculumNameFor('Swim without Stress - 1 Stroke Plan [SwS - 1SP]'),
      'Swim without Stress - 1 Stroke Plan [SwS - 1SP]'
    )
    assert.equal(curriculumNameFor('Full'), 'Full')
  })

  test('a Level with classes brings them in, with objective, goals, skills and prerequisites', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: org.id }).create()
    const { level, stages } = await seedProgramLevel(
      [
        { name: 'Water entry', classesCount: 8, skills: ['Bubbles', 'Front float'] },
        { name: 'Floating', classesCount: 8, skills: ['Star float'] },
        { name: 'Diving', classesCount: 1, skills: [] },
      ],
      org.id
    )
    const [entry, floating] = stages
    const levelSkills = await LevelStageSkill.query().orderBy('id')
    const bank = []
    for (const [index, skill] of levelSkills.entries()) {
      bank.push(await seedBankSkill(org.id, skill, index + 1))
    }
    const [bubbles, frontFloat, starFloat] = bank

    // Classes must run a curriculum class; keep it in another organisation so the import ignores it.
    const elsewhere = await OrganisationFactory.create()
    const placeholder = await CurriculumClass.create({
      organisationId: elsewhere.id,
      name: 'Placeholder',
      durationMinutes: 45,
    })
    let code = 0
    async function seedClass(
      stageId: number,
      fields: Partial<{
        name: string
        aim: string | null
        assessmentGoals: string | null
        durationMinutes: number
        prerequisiteStageId: number | null
      }>,
      skillIds: number[] = []
    ) {
      code++
      const swimmingClass = await SwimmingClass.create({
        schoolId: school.id,
        levelId: level.id,
        levelStageId: stageId,
        curriculumClassId: placeholder.id,
        code: `ST00CL${code}`,
        name: 'Class',
        durationMinutes: 45,
        aim: null,
        assessmentGoals: null,
        ...fields,
      })
      for (const skillBankSkillId of skillIds) {
        await ClassSkill.create({ swimmingClassId: swimmingClass.id, skillBankSkillId })
      }
      return swimmingClass
    }

    await seedClass(
      entry.id,
      {
        name: 'Water confidence WC01',
        aim: 'Getting used to the water',
        assessmentGoals: JSON.stringify(['Enter the pool', ' ', 'Blow bubbles']),
        durationMinutes: 40,
      },
      [bubbles.id]
    )
    // A schedule-like class with no aim and no goals is not teaching content.
    await seedClass(entry.id, { name: 'Aquatic therapy — Saturday' }, [bubbles.id, frontFloat.id])
    // Its own stage as prerequisite: only the classes placed before it count.
    await seedClass(
      entry.id,
      {
        name: 'Front floats WC02',
        assessmentGoals: JSON.stringify(['Float for 5 seconds']),
        prerequisiteStageId: entry.id,
      },
      [frontFloat.id]
    )
    // The same class run again (another day or school) is taken once.
    await seedClass(entry.id, { name: 'water confidence wc01 ', aim: 'Again' }, [frontFloat.id])
    await seedClass(
      floating.id,
      { name: 'Star floats FL01', aim: 'Floating on the back', prerequisiteStageId: entry.id },
      [starFloat.id]
    )
    // A prerequisite stage placed later is not a prerequisite here.
    await seedClass(entry.id, {
      name: 'Back floats WC03',
      aim: 'Floating on the back',
      prerequisiteStageId: floating.id,
    })

    const { curriculum } = await service().importLevel(org.id, level.id)
    assert.equal(curriculum.name, 'Aquatic therapy')

    const outline = await new CurriculumOutlineService().outline(curriculum.id)
    assert.deepEqual(
      outline.stages.map((stage) => stage.placements.map((e) => [e.code, e.name])),
      [
        [
          ['1.1', 'Water confidence WC01'],
          ['1.2', 'Front floats WC02'],
          ['1.3', 'Back floats WC03'],
        ],
        [['2.1', 'Star floats FL01']],
        // A Level stage with no classes still gets empty numbered classes.
        [['3.1', 'Aquatic therapy · Diving · Class 1']],
      ]
    )

    const confidence = await CurriculumClass.findByOrFail('name', 'Water confidence WC01')
    assert.equal(confidence.durationMinutes, 40)
    assert.equal(confidence.mainObjective, 'Getting used to the water')
    const goals = await CurriculumClassGoal.query()
      .where('curriculumClassId', confidence.id)
      .orderBy('position')
    assert.deepEqual(
      goals.map((goal) => [goal.position, goal.text]),
      [
        [1, 'Enter the pool'],
        [2, 'Blow bubbles'],
      ]
    )

    const library = await CurriculumClass.query().where('organisationId', org.id)
    const classByName = new Map(library.map((c) => [c.name, c]))
    async function skillsOf(name: string) {
      const rows = await CurriculumClassSkill.query()
        .where('curriculumClassId', classByName.get(name)!.id)
        .orderBy('skillBankSkillId')
      return rows.map((row) => row.skillBankSkillId)
    }
    assert.deepEqual(await skillsOf('Water confidence WC01'), [bubbles.id])
    assert.deepEqual(await skillsOf('Front floats WC02'), [frontFloat.id])
    assert.deepEqual(await skillsOf('Star floats FL01'), [starFloat.id])

    async function prerequisitesOf(name: string) {
      const rows = await CurriculumClassPrerequisite.query()
        .where('curriculumClassId', classByName.get(name)!.id)
        .preload('prerequisite')
      return rows.map((row) => row.prerequisite.name).sort()
    }
    assert.deepEqual(await prerequisitesOf('Water confidence WC01'), [])
    assert.deepEqual(await prerequisitesOf('Front floats WC02'), ['Water confidence WC01'])
    assert.deepEqual(await prerequisitesOf('Back floats WC03'), [])
    assert.deepEqual(await prerequisitesOf('Star floats FL01'), [
      'Back floats WC03',
      'Front floats WC02',
      'Water confidence WC01',
    ])
    assert.isFalse(classByName.has('Aquatic therapy — Saturday'))
  })

  test("another organisation's levels are neither listed nor importable", async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const own = await seedProgramLevel(undefined, org.id)
    const foreign = await seedProgramLevel(undefined, other.id)
    const before = await programRows()

    const listed = await service().levels(org.id)
    assert.deepEqual(
      listed.map((entry) => entry.id),
      [own.level.id]
    )

    let refusal: { code?: string } | undefined
    try {
      await service().importLevel(org.id, foreign.level.id)
    } catch (error) {
      refusal = error as { code?: string }
    }
    assert.equal(refusal?.code, 'E_ROW_NOT_FOUND')
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 0)
    assert.deepEqual(await programRows(), before)
  })
})
