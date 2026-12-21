import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import MoveCurriculumClass from '../../../commands/move_curriculum_class.js'
import RepairCurriculumLinks from '../../../commands/repair_curriculum_links.js'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import type Program from '#models/program'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import SwimYear from '#models/swim_year'
import SwimmingClass from '#models/swimming_class'
import ClassLesson from '#models/class_lesson'
import Signup from '#models/signup'
import Enrollment from '#models/enrollment'
import CurriculumClassMoveService from '#services/curriculum_class_move_service'
import CurriculumClassMoveException from '#exceptions/curriculum_class_move_exception'
import { EnrollmentStatus } from '#values/enrollment_status'

async function makeLevel(program: Program, curriculum: Curriculum, stageNames: string[]) {
  const level = await Level.create({
    programId: program.id,
    curriculumId: curriculum.id,
    code: `LVL${Math.floor(Math.random() * 1_000_000)}`,
    name: curriculum.name,
    ageGroup: '4-7',
    audience: 'child',
    description: `${curriculum.name} level`,
    defaultFee: 600_000,
    capacity: 10,
    classesCount: 30,
  })
  const stages: Record<string, LevelStage> = {}
  for (const [index, name] of stageNames.entries()) {
    stages[name] = await LevelStage.create({
      levelId: level.id,
      code: `L${level.id}ST${index + 1}`,
      name,
      position: index + 1,
      classesCount: null,
      description: null,
    })
  }
  return { level, stages }
}

async function makeCurriculum(organisationId: number, name: string, stageNames: string[]) {
  const curriculum = await Curriculum.create({ organisationId, name })
  const stages: Record<string, CurriculumStage> = {}
  for (const [index, stageName] of stageNames.entries()) {
    stages[stageName] = await CurriculumStage.create({
      curriculumId: curriculum.id,
      name: stageName,
      position: index + 1,
    })
  }
  return { curriculum, stages }
}

/**
 * The prod shape: "Aquatic Survival WTS 003" sits third... here second, in
 * Watersmart's Starter stage (between two other classes), scheduled on the
 * Watersmart level with lessons; Intermediate has a Survivor stage holding
 * one class, and an Intermediate level with a same-named stage.
 */
async function seed() {
  const organisation = await OrganisationFactory.create()
  const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
  const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()

  const watersmart = await makeCurriculum(organisation.id, 'Watersmart', ['Starter', 'Improver'])
  const intermediate = await makeCurriculum(organisation.id, 'Intermediate', [
    'Stroke room',
    'Survivor',
  ])

  const make = (name: string) =>
    CurriculumClass.create({ organisationId: organisation.id, name, durationMinutes: 45 })
  const entry = await make('Water Entry WTS 001')
  const survival = await make('Aquatic Survival WTS 003')
  const floating = await make('Floating WTS 004')
  const developing = await make('Developing Aquatic Survival Skills ELE007')

  const place = (
    curriculumId: number,
    stage: CurriculumStage,
    cls: CurriculumClass,
    position: number
  ) =>
    CurriculumStageClass.create({
      curriculumId,
      curriculumStageId: stage.id,
      curriculumClassId: cls.id,
      position,
    })
  await place(watersmart.curriculum.id, watersmart.stages.Starter, entry, 1)
  const survivalPlacement = await place(
    watersmart.curriculum.id,
    watersmart.stages.Starter,
    survival,
    2
  )
  await place(watersmart.curriculum.id, watersmart.stages.Starter, floating, 3)
  await place(intermediate.curriculum.id, intermediate.stages.Survivor, developing, 1)

  const watersmartLevel = await makeLevel(program, watersmart.curriculum, ['Starter', 'Improver'])
  const intermediateLevel = await makeLevel(program, intermediate.curriculum, [
    'Stroke room',
    'Survivor',
  ])

  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: '2026/2027',
    startsOn: DateTime.fromISO('2026-09-01'),
    endsOn: DateTime.fromISO('2027-08-31'),
  })
  const term = await swimYear.related('terms').create({
    name: 'Cycle Two',
    position: 2,
    startsOn: DateTime.fromISO('2026-09-01'),
    endsOn: DateTime.fromISO('2026-12-31'),
  })

  const scheduled = await SwimmingClass.create({
    schoolId: school.id,
    levelId: watersmartLevel.level.id,
    levelStageId: watersmartLevel.stages.Starter.id,
    termId: term.id,
    curriculumClassId: survival.id,
    code: 'ST01CL35',
    name: survival.name,
    aim: null,
    assessmentGoals: null,
    weekday: 2,
    startTime: '17:00',
    durationMinutes: 45,
    location: 'Kumasi',
  })
  for (const day of ['2026-09-08', '2026-09-15']) {
    await ClassLesson.create({ swimmingClassId: scheduled.id, date: DateTime.fromISO(day) })
  }

  return {
    organisation,
    school,
    swimYear,
    term,
    watersmart,
    intermediate,
    survival,
    survivalPlacement,
    developing,
    watersmartLevel,
    intermediateLevel,
    scheduled,
  }
}

async function placements(stageId: number) {
  const rows = await db
    .from('curriculum_stage_classes')
    .where('curriculum_stage_id', stageId)
    .orderBy('position')
    .select('curriculum_class_id', 'position')
  return rows.map((row) => [row.curriculum_class_id, row.position])
}

async function snapshot() {
  const result: Record<string, unknown[]> = {}
  for (const table of [
    'curriculum_stage_classes',
    'swimming_classes',
    'class_lessons',
    'enrollments',
  ]) {
    result[table] = await db.from(table).orderBy('id')
  }
  return result
}

async function placeChild(fixture: Awaited<ReturnType<typeof seed>>) {
  const signup = await Signup.create({
    schoolId: fixture.school.id,
    contactName: 'Parent',
    contactEmail: 'parent@example.com',
    contactPhone: '0555000111',
    whatsapp: null,
    message: null,
  })
  const learner = await signup.related('learners').create({
    firstName: 'Kofi',
    lastName: 'Mensah',
    dateOfBirth: DateTime.fromISO('2018-01-01'),
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  })
  return Enrollment.create({
    schoolId: fixture.school.id,
    levelId: fixture.watersmartLevel.level.id,
    swimYearId: fixture.swimYear.id,
    learnerId: learner.id,
    termId: fixture.term.id,
    status: EnrollmentStatus.ACTIVE,
    price: 600_000,
    currency: 'GHS',
    swimmingClassId: fixture.scheduled.id,
  })
}

test.group('CurriculumClassMoveService.move', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('moves the placement to the end of the target stage and closes the gap', async ({
    assert,
  }) => {
    const fixture = await seed()
    const { watersmart, intermediate, survival, developing } = fixture

    const summary = await new CurriculumClassMoveService().move(
      'Aquatic Survival WTS 003',
      'Intermediate',
      'survivor'
    )

    assert.equal(summary.to.stageId, intermediate.stages.Survivor.id)
    assert.equal(summary.to.position, 2)
    const moved = await CurriculumStageClass.findOrFail(fixture.survivalPlacement.id)
    assert.equal(moved.curriculumId, intermediate.curriculum.id)
    assert.equal(moved.curriculumStageId, intermediate.stages.Survivor.id)
    assert.deepEqual(await placements(intermediate.stages.Survivor.id), [
      [developing.id, 1],
      [survival.id, 2],
    ])
    // The Starter stage closes up: 1, 2 with no gap.
    const starter = await placements(watersmart.stages.Starter.id)
    assert.deepEqual(
      starter.map(([, position]) => position),
      [1, 2]
    )
    assert.notInclude(
      starter.map(([id]) => id),
      survival.id
    )
  })

  test("moves the scheduled class, with its lessons, to the target level's same-named stage", async ({
    assert,
  }) => {
    const { survival, scheduled, intermediateLevel } = await seed()

    const summary = await new CurriculumClassMoveService().move(
      survival.id,
      'Intermediate',
      'Survivor'
    )

    await scheduled.refresh()
    assert.equal(scheduled.levelId, intermediateLevel.level.id)
    assert.equal(scheduled.levelStageId, intermediateLevel.stages.Survivor.id)
    assert.equal(scheduled.weekday, 2)
    assert.equal(scheduled.startTime, '17:00')
    assert.lengthOf(await ClassLesson.query().where('swimmingClassId', scheduled.id), 2)
    assert.deepEqual(
      summary.movedClasses.map((row) => [row.id, row.lessons]),
      [[scheduled.id, 2]]
    )
  })

  test('refuses, changing nothing, when a child is placed on the class', async ({ assert }) => {
    const fixture = await seed()
    const enrolment = await placeChild(fixture)
    const before = await snapshot()

    const error = await new CurriculumClassMoveService()
      .move(fixture.survival.id, 'Intermediate', 'Survivor')
      .catch((caught) => caught)

    assert.instanceOf(error, CurriculumClassMoveException)
    assert.include(error.message, `enrolment ${enrolment.id}`)
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses when the target curriculum has no such stage', async ({ assert }) => {
    const fixture = await seed()
    const before = await snapshot()

    const error = await new CurriculumClassMoveService()
      .move(fixture.survival.id, 'Intermediate', 'Survival')
      .catch((caught) => caught)

    assert.instanceOf(error, CurriculumClassMoveException)
    assert.include(error.message, 'no stage called "Survival"')
    assert.deepEqual(await snapshot(), before)
  })

  test("refuses when the target level has no stage of the curriculum stage's name", async ({
    assert,
  }) => {
    const fixture = await seed()
    await fixture.intermediateLevel.stages.Survivor.merge({ name: 'Survival room' }).save()
    const before = await snapshot()

    const error = await new CurriculumClassMoveService()
      .move(fixture.survival.id, 'Intermediate', 'Survivor')
      .catch((caught) => caught)

    assert.instanceOf(error, CurriculumClassMoveException)
    assert.include(error.message, 'has no stage called "Survivor"')
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses when the class would duplicate one already on the target level', async ({
    assert,
  }) => {
    const fixture = await seed()
    await SwimmingClass.create({
      schoolId: fixture.school.id,
      levelId: fixture.intermediateLevel.level.id,
      levelStageId: fixture.intermediateLevel.stages.Survivor.id,
      termId: fixture.term.id,
      curriculumClassId: fixture.survival.id,
      code: 'ST01CL99',
      name: fixture.survival.name,
      aim: null,
      assessmentGoals: null,
      weekday: null,
      startTime: null,
      durationMinutes: 45,
      location: null,
    })
    const before = await snapshot()

    const error = await new CurriculumClassMoveService()
      .move(fixture.survival.id, 'Intermediate', 'Survivor')
      .catch((caught) => caught)

    assert.instanceOf(error, CurriculumClassMoveException)
    assert.include(error.message, 'would duplicate class ST01CL99')
    assert.deepEqual(await snapshot(), before)
  })

  test('a dry run reports the move and writes nothing', async ({ assert }) => {
    const fixture = await seed()
    const before = await snapshot()

    const summary = await new CurriculumClassMoveService().move(
      fixture.survival.id,
      fixture.intermediate.curriculum.id,
      'Survivor',
      { dryRun: true }
    )

    assert.lengthOf(summary.movedClasses, 1)
    assert.equal(summary.to.position, 2)
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses a placement whose curriculum disagrees with its stage', async ({ assert }) => {
    const fixture = await seed()
    await db
      .from('curriculum_stage_classes')
      .where('id', fixture.survivalPlacement.id)
      .update({ curriculum_id: fixture.intermediate.curriculum.id })

    const error = await new CurriculumClassMoveService()
      .move(fixture.survival.id, 'Intermediate', 'Survivor')
      .catch((caught) => caught)

    assert.instanceOf(error, CurriculumClassMoveException)
    assert.include(error.message, 'curriculum:repair-links')
  })
})

test.group('CurriculumClassMoveService.repairLinks', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("re-points a placement at its stage's curriculum", async ({ assert }) => {
    const fixture = await seed()
    // ELE007 on prod: in Intermediate's Survivor stage, but its row says Elementary.
    const elementary = await Curriculum.create({
      organisationId: fixture.organisation.id,
      name: 'Elementary',
    })
    const placement = await CurriculumStageClass.query()
      .where('curriculumClassId', fixture.developing.id)
      .firstOrFail()
    await db
      .from('curriculum_stage_classes')
      .where('id', placement.id)
      .update({ curriculum_id: elementary.id })

    const dry = await new CurriculumClassMoveService().repairLinks({ dryRun: true })
    assert.deepEqual(
      dry.map((row) => [row.placementId, row.fromCurriculumId, row.toCurriculumId]),
      [[placement.id, elementary.id, fixture.intermediate.curriculum.id]]
    )
    await placement.refresh()
    assert.equal(placement.curriculumId, elementary.id)

    const repaired = await new CurriculumClassMoveService().repairLinks()
    assert.lengthOf(repaired, 1)
    await placement.refresh()
    assert.equal(placement.curriculumId, fixture.intermediate.curriculum.id)
    assert.equal(placement.curriculumStageId, fixture.intermediate.stages.Survivor.id)
    assert.lengthOf(await new CurriculumClassMoveService().repairLinks(), 0)
  })
})

test.group('curriculum:move-class and curriculum:repair-links commands', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.timeout(20000)

  async function run(
    command: typeof MoveCurriculumClass | typeof RepairCurriculumLinks,
    args: string[]
  ) {
    const instance = await ace.create(command, args)
    instance.ui.switchMode('raw')
    await instance.exec()
    const output = instance.ui.logger
      .getLogs()
      .map((entry) => entry.message)
      .join('\n')
    return { instance, output }
  }

  test('--dry-run prints the move and saves nothing; then it moves', async ({ assert }) => {
    const fixture = await seed()
    const before = await snapshot()

    const dry = await run(MoveCurriculumClass, [
      'Aquatic Survival WTS 003',
      'Intermediate',
      'Survivor',
      '--dry-run',
    ])
    assert.equal(dry.instance.exitCode ?? 0, 0)
    assert.include(dry.output, 'Dry run')
    assert.include(dry.output, 'Watersmart / Starter -> Intermediate / Survivor (position 2)')
    assert.include(dry.output, 'moved class ST01CL35')
    assert.deepEqual(await snapshot(), before)

    const real = await run(MoveCurriculumClass, [
      'Aquatic Survival WTS 003',
      'Intermediate',
      'Survivor',
    ])
    assert.include(real.output, 'Moved.')
    await fixture.scheduled.refresh()
    assert.equal(fixture.scheduled.levelId, fixture.intermediateLevel.level.id)
  })

  test('a refusal exits with code 1', async ({ assert }) => {
    const fixture = await seed()
    await placeChild(fixture)

    const { instance, output } = await run(MoveCurriculumClass, [
      String(fixture.survival.id),
      'Intermediate',
      'Survivor',
    ])
    assert.equal(instance.exitCode, 1)
    assert.include(output, 'placed on it')
  })

  test('repair-links reports what it fixed', async ({ assert }) => {
    const fixture = await seed()
    await db
      .from('curriculum_stage_classes')
      .where('curriculum_class_id', fixture.developing.id)
      .update({ curriculum_id: fixture.watersmart.curriculum.id })

    const { instance, output } = await run(RepairCurriculumLinks, [])
    assert.equal(instance.exitCode ?? 0, 0)
    assert.include(output, '1 placement(s) repaired')
    assert.include(
      output,
      `curriculum ${fixture.watersmart.curriculum.id} -> ${fixture.intermediate.curriculum.id}`
    )
  })
})
