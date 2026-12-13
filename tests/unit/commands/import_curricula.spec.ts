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
    assert.include(text, `${org.name} (organisation ${org.id})`)
    assert.include(text, program.name)
    assert.include(text, 'Imported Aquatic therapy as Aquatic therapy: 2 stages, 3 classes')
    assert.notInclude(text, 'Published')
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
    assert.include(output(command), 'Imported Aquatic therapy as Aquatic therapy: 1 stage, 1 class')
    assert.include(output(command), 'Published Aquatic therapy')
  })

  test('--publish leaves a curriculum with warnings as a draft', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id), '--publish'])
    command.assertSucceeded()

    const curriculum = await Curriculum.query().where('organisationId', org.id).firstOrFail()
    assert.equal(curriculum.status, 'draft')
    // Its three new classes have no skills yet.
    assert.include(
      output(command),
      'Left Aquatic therapy as draft: 3 classes without skills — publish in the app or re-run with --publish --force'
    )
  })

  test('--publish --force publishes despite warnings, listing each one', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id), '--publish', '--force'])
    command.assertSucceeded()

    const curriculum = await Curriculum.query().where('organisationId', org.id).firstOrFail()
    assert.equal(curriculum.status, 'published')
    const text = output(command)
    assert.include(text, 'Published Aquatic therapy despite 3 classes without skills (--force):')
    assert.include(text, '1.1 Aquatic therapy · Water entry · Class 1: no skills')
    assert.include(text, '1.2 Aquatic therapy · Water entry · Class 2: no skills')
    assert.include(text, '2.1 Aquatic therapy · Floating · Class 1: no skills')
  })

  test('--force without --publish is refused', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id), '--force'])
    command.assertFailed()
    assert.include(output(command), '--force only works together with --publish.')
    assert.lengthOf(await Curriculum.all(), 0)
  })

  test('re-running with --publish publishes an existing draft', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)
    const first = await runCommand(['--organisation', String(org.id)])
    first.assertSucceeded()

    const dryRun = await runCommand([
      '--organisation',
      String(org.id),
      '--publish',
      '--force',
      '--dry-run',
    ])
    dryRun.assertSucceeded()
    assert.include(
      output(dryRun),
      'Would publish existing draft Aquatic therapy despite 3 classes without skills'
    )

    const gated = await runCommand(['--organisation', String(org.id), '--publish'])
    gated.assertSucceeded()
    assert.include(output(gated), 'Left Aquatic therapy as draft: 3 classes without skills')

    const forced = await runCommand(['--organisation', String(org.id), '--publish', '--force'])
    forced.assertSucceeded()
    const text = output(forced)
    assert.include(text, 'Skipped Aquatic therapy: already imported as Aquatic therapy')
    assert.include(
      text,
      'Published existing draft Aquatic therapy despite 3 classes without skills (--force):'
    )

    const curricula = await Curriculum.query().where('organisationId', org.id)
    assert.deepEqual(
      curricula.map((curriculum) => [curriculum.name, curriculum.status]),
      [['Aquatic therapy', 'published']]
    )
  })

  test('--dry-run writes nothing', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    await seedProgramLevel(undefined, org.id)

    const command = await runCommand(['--organisation', String(org.id), '--dry-run'])
    command.assertSucceeded()

    assert.lengthOf(await Curriculum.query().where('organisationId', org.id), 0)
    assert.lengthOf(await CurriculumClass.query().where('organisationId', org.id), 0)
    assert.include(output(command), 'Would import Aquatic therapy as Aquatic therapy: 2 stages')

    const publishing = await runCommand([
      '--organisation',
      String(org.id),
      '--dry-run',
      '--publish',
    ])
    publishing.assertSucceeded()
    assert.include(output(publishing), `Dry run: ${org.name} (organisation ${org.id})`)
    assert.include(output(publishing), '2 stages (publish outcome not checked in dry run)')
    assert.lengthOf(await Curriculum.query().where('organisationId', org.id), 0)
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

    // --organisation is a required flag: ace refuses to run without it.
    await assert.rejects(() => runCommand([]))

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
