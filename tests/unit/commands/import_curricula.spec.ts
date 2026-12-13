import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import testUtils from '@adonisjs/core/services/test_utils'
import ImportCurricula from '../../../commands/import_curricula.js'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import ClassSkill from '#models/class_skill'
import LevelStageSkill from '#models/level_stage_skill'
import SwimmingClass from '#models/swimming_class'
import { SchoolFactory } from '#database/factories/school_factory'
import { seedBankSkill, seedProgramLevel } from '#tests/helpers'

async function runCommand(args: string[]) {
  const command = await ace.create(ImportCurricula, args)
  command.ui.switchMode('raw')
  await command.exec()
  return command
}

function output(command: ImportCurricula) {
  return command.ui.logger
    .getLogs()
    .map((entry) => entry.message)
    .join('\n')
}

test.group('curriculum:import command', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.timeout(20000)

  test('imports a program into a draft curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const { program } = await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id)])
    command.assertSucceeded()

    const curricula = await Curriculum.query().where('organisationId', org.id)
    assert.deepEqual(
      curricula.map((curriculum) => [curriculum.name, curriculum.status]),
      [['Aquatic therapy', 'draft']]
    )
    const stages = await CurriculumStage.query()
      .where('curriculumId', curricula[0].id)
      .orderBy('position')
    assert.deepEqual(
      stages.map((stage) => stage.name),
      ['Water entry', 'Floating']
    )
    const text = output(command)
    assert.include(text, program.name)
    assert.include(text, 'Imported Aquatic therapy as Aquatic therapy: 2 stages, 3 classes (draft)')
  })

  test('--publish publishes a curriculum without warnings', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const school = await SchoolFactory.merge({ organisationId: org.id }).create()
    const { program, level, stages } = await seedProgramLevel(
      [{ name: 'Water entry', classesCount: 1, skills: ['Bubbles'] }],
      org.id
    )
    const levelSkill = await LevelStageSkill.query()
      .where('levelStageId', stages[0].id)
      .firstOrFail()
    const bankSkill = await seedBankSkill(org.id, levelSkill)
    // A Level class has to run a curriculum class; this one is in another organisation.
    const elsewhere = await OrganisationFactory.create()
    const placeholder = await CurriculumClass.create({
      organisationId: elsewhere.id,
      name: 'Placeholder',
      durationMinutes: 45,
    })
    const swimmingClass = await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: stages[0].id,
      curriculumClassId: placeholder.id,
      code: 'ST00CL1',
      name: 'Water confidence',
      durationMinutes: 40,
      aim: 'Getting used to the water',
      assessmentGoals: null,
    })
    await ClassSkill.create({ swimmingClassId: swimmingClass.id, skillBankSkillId: bankSkill.id })

    const command = await runCommand([
      '--organisation',
      String(org.id),
      '--program',
      String(program.id),
      '--publish',
    ])
    command.assertSucceeded()

    const curriculum = await Curriculum.query().where('organisationId', org.id).firstOrFail()
    assert.equal(curriculum.status, 'published')
    assert.include(output(command), ': 1 stage, 1 class (published)')
  })

  test('--publish leaves a curriculum with warnings as a draft', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id), '--publish'])
    command.assertSucceeded()

    const curriculum = await Curriculum.query().where('organisationId', org.id).firstOrFail()
    assert.equal(curriculum.status, 'draft')
    // Its three new classes have no skills yet.
    assert.include(output(command), '(draft, not published: 3 warnings)')
  })

  test('--dry-run writes nothing', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id), '--dry-run'])
    command.assertSucceeded()

    assert.lengthOf(await Curriculum.query().where('organisationId', org.id), 0)
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 0)
    assert.include(output(command), 'Would import Aquatic therapy as Aquatic therapy: 2 stages')
  })

  test('re-running skips an already imported program', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)
    const first = await runCommand(['--organisation', String(org.id)])
    first.assertSucceeded()
    const second = await runCommand(['--organisation', String(org.id)])
    second.assertSucceeded()

    assert.lengthOf(await Curriculum.query().where('organisationId', org.id), 1)
    assert.include(output(second), 'Skipped Aquatic therapy: already imported as Aquatic therapy')
  })

  test('refuses a missing organisation or a program of another organisation', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const { program } = await seedProgramLevel(undefined, other.id)

    const noOrganisation = await runCommand([])
    noOrganisation.assertFailed()

    const foreign = await runCommand([
      '--organisation',
      String(org.id),
      '--program',
      String(program.id),
    ])
    foreign.assertFailed()
    assert.include(output(foreign), `No program with id ${program.id}`)
    assert.lengthOf(await Curriculum.all(), 0)
  })
})
