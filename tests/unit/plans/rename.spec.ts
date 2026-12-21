import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import RenamePlans, { parsePlanRename } from '../../../commands/rename_plans.js'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import type Program from '#models/program'
import type Organisation from '#models/organisation'
import Plan from '#models/plan'
import PlanRenameService from '#services/plan_rename_service'
import PlanRenameException from '#exceptions/plan_rename_exception'

async function seedPlan(
  organisation: Organisation,
  program: Program,
  overrides: Record<string, unknown> = {}
) {
  const level = await program.related('levels').create({
    code: 'P01L01',
    name: 'Watersmart',
    ageGroup: '4-7',
    description: 'Level description',
    defaultFee: 6_000,
    capacity: 10,
    classesCount: 10,
    audience: 'child',
  })
  return Plan.create({
    organisationId: organisation.id,
    levelId: level.id,
    name: 'Watersmart - Gaia Full',
    description: null,
    lessonsPerCycle: 10,
    defaultFee: 600_000,
    position: 1,
    isActive: true,
    ...overrides,
  })
}

async function snapshot() {
  const rows = await Plan.query().orderBy('id')
  return rows.map((plan) => ({
    id: plan.id,
    name: plan.name,
    lessonsPerCycle: plan.lessonsPerCycle,
  }))
}

test.group('parsePlanRename', () => {
  test('parses an id, name and lessons per cycle', ({ assert }) => {
    assert.deepEqual(parsePlanRename('1=Full:30'), { planId: 1, name: 'Full', lessonsPerCycle: 30 })
  })

  test('parses an id and name with no lessons per cycle', ({ assert }) => {
    assert.deepEqual(parsePlanRename('2=Half'), {
      planId: 2,
      name: 'Half',
      lessonsPerCycle: undefined,
    })
  })

  test('rejects an argument with no "="', ({ assert }) => {
    assert.throws(() => parsePlanRename('Full:30'), /not a valid rename/)
  })

  test('rejects an argument with an empty name', ({ assert }) => {
    assert.throws(() => parsePlanRename('1=:30'), /name cannot be empty/)
  })
})

test.group('PlanRenameService.rename', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('renames a plan and sets its lessons per cycle', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)

    const summary = await new PlanRenameService().rename([
      { planId: plan.id, name: 'Full', lessonsPerCycle: 30 },
    ])

    assert.lengthOf(summary.changes, 1)
    assert.equal(summary.changes[0].nameBefore, 'Watersmart - Gaia Full')
    assert.equal(summary.changes[0].nameAfter, 'Full')
    assert.equal(summary.changes[0].lessonsPerCycleBefore, 10)
    assert.equal(summary.changes[0].lessonsPerCycleAfter, 30)

    await plan.refresh()
    assert.equal(plan.name, 'Full')
    assert.equal(plan.lessonsPerCycle, 30)
  })

  test('renaming without lessons per cycle leaves it unchanged', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)

    await new PlanRenameService().rename([{ planId: plan.id, name: 'Full' }])

    await plan.refresh()
    assert.equal(plan.name, 'Full')
    assert.equal(plan.lessonsPerCycle, 10)
  })

  test('renames several plans in one call', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const full = await seedPlan(organisation, program, { name: 'Watersmart - Gaia Full' })
    const half = await seedPlan(organisation, program, {
      name: 'Watersmart - Gaia Half',
      lessonsPerCycle: 20,
    })

    await new PlanRenameService().rename([
      { planId: full.id, name: 'Full', lessonsPerCycle: 30 },
      { planId: half.id, name: 'Half', lessonsPerCycle: 20 },
    ])

    await full.refresh()
    await half.refresh()
    assert.equal(full.name, 'Full')
    assert.equal(half.name, 'Half')
  })

  test('refuses an unknown plan id, changing nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)
    const before = await snapshot()

    const error = await new PlanRenameService()
      .rename([
        { planId: plan.id, name: 'Full', lessonsPerCycle: 30 },
        { planId: 999_999, name: 'Half', lessonsPerCycle: 20 },
      ])
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, PlanRenameException)
    assert.include(error.message, '999999 does not exist')
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses plans that span more than one organisation, changing nothing', async ({
    assert,
  }) => {
    const organisationA = await OrganisationFactory.create()
    const programA = await ProgramFactory.merge({ organisationId: organisationA.id }).create()
    const planA = await seedPlan(organisationA, programA)

    const organisationB = await OrganisationFactory.create()
    const programB = await ProgramFactory.merge({ organisationId: organisationB.id }).create()
    const planB = await seedPlan(organisationB, programB)

    const before = await snapshot()

    const error = await new PlanRenameService()
      .rename([
        { planId: planA.id, name: 'Full' },
        { planId: planB.id, name: 'Full' },
      ])
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, PlanRenameException)
    assert.include(error.message, 'more than one organisation')
    assert.deepEqual(await snapshot(), before)
  })

  test("refuses lessons per cycle above the validator's max (200), changing nothing", async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)
    const before = await snapshot()

    const error = await new PlanRenameService()
      .rename([{ planId: plan.id, name: 'Full', lessonsPerCycle: 201 }])
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, PlanRenameException)
    assert.include(error.message, 'whole number between 1 and 200')
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses lessons per cycle of 0, changing nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)
    const before = await snapshot()

    const error = await new PlanRenameService()
      .rename([{ planId: plan.id, name: 'Full', lessonsPerCycle: 0 }])
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, PlanRenameException)
    assert.include(error.message, 'whole number between 1 and 200')
    assert.deepEqual(await snapshot(), before)
  })

  test("refuses a name longer than the validator's max (80 chars), changing nothing", async ({
    assert,
  }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)
    const before = await snapshot()
    const tooLong = 'A'.repeat(81)

    const error = await new PlanRenameService()
      .rename([{ planId: plan.id, name: tooLong }])
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, PlanRenameException)
    assert.include(error.message, 'cannot be longer than 80 characters')
    assert.deepEqual(await snapshot(), before)
  })

  test('trims surrounding spaces from the name', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)

    await new PlanRenameService().rename([{ planId: plan.id, name: '  Full  ' }])

    await plan.refresh()
    assert.equal(plan.name, 'Full')
  })

  test('a dry run reports the changes and writes nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)
    const before = await snapshot()

    const summary = await new PlanRenameService().rename(
      [{ planId: plan.id, name: 'Full', lessonsPerCycle: 30 }],
      { dryRun: true }
    )

    assert.equal(summary.changes[0].nameAfter, 'Full')
    assert.deepEqual(await snapshot(), before)
  })
})

test.group('plans:rename command', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  async function run(args: string[]) {
    const command = await ace.create(RenamePlans, args)
    command.ui.switchMode('raw')
    await command.exec()
    const output = command.ui.logger
      .getLogs()
      .map((entry) => entry.message)
      .join('\n')
    return { command, output }
  }

  test('--dry-run prints the change and saves nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)

    const { command, output } = await run([`${plan.id}=Full:30`, '--dry-run'])

    assert.equal(command.exitCode ?? 0, 0)
    assert.include(output, 'Dry run')
    assert.include(output, '"Watersmart - Gaia Full" -> "Full"')
    await plan.refresh()
    assert.equal(plan.name, 'Watersmart - Gaia Full')
  })

  test('renames for real', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const full = await seedPlan(organisation, program, { name: 'Watersmart - Gaia Full' })
    const half = await seedPlan(organisation, program, {
      name: 'Watersmart - Gaia Half',
      lessonsPerCycle: 20,
    })

    const { output } = await run([`${full.id}=Full:30`, `${half.id}=Half:20`])

    assert.include(output, 'Renamed')
    await full.refresh()
    await half.refresh()
    assert.equal(full.name, 'Full')
    assert.equal(full.lessonsPerCycle, 30)
    assert.equal(half.name, 'Half')
    assert.equal(half.lessonsPerCycle, 20)
  })

  test('an invalid argument exits with code 1 and changes nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)

    const { command, output } = await run(['not-valid'])

    assert.equal(command.exitCode, 1)
    assert.include(output, 'not a valid rename')
    await plan.refresh()
    assert.equal(plan.name, 'Watersmart - Gaia Full')
  })

  test('a refusal exits with code 1 and changes nothing', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const plan = await seedPlan(organisation, program)

    const { command, output } = await run([`${plan.id}=Full`, '999999=Half'])

    assert.equal(command.exitCode, 1)
    assert.include(output, '999999 does not exist')
    await plan.refresh()
    assert.equal(plan.name, 'Watersmart - Gaia Full')
  })
})
