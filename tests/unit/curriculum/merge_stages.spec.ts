import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import MergeCurriculumStages from '../../../commands/merge_curriculum_stages.js'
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
import LevelStageSkill from '#models/level_stage_skill'
import LevelStageActivity from '#models/level_stage_activity'
import SkillBankSkill from '#models/skill_bank_skill'
import { SkillBankFamilyKey } from '#values/skill_bank_family'
import SwimYear from '#models/swim_year'
import type Term from '#models/term'
import SwimmingClass from '#models/swimming_class'
import ClassLesson from '#models/class_lesson'
import Signup from '#models/signup'
import Enrollment from '#models/enrollment'
import CurriculumStageMergeService from '#services/curriculum_stage_merge_service'
import CurriculumStageMergeException from '#exceptions/curriculum_stage_merge_exception'
import { EnrollmentStatus } from '#values/enrollment_status'

const STAGES = ['Stroke room', 'Train room', 'Transition', 'Survivor']

async function makeLevel(
  program: Program,
  curriculum: Curriculum,
  name: string,
  classesCounts: (number | null)[]
) {
  const level = await Level.create({
    programId: program.id,
    curriculumId: curriculum.id,
    code: `LVL${Math.floor(Math.random() * 1_000_000)}`,
    name,
    ageGroup: '7-12',
    audience: 'child',
    description: `${name} level`,
    defaultFee: 600_000,
    capacity: 10,
    classesCount: 30,
  })
  const stages: Record<string, LevelStage> = {}
  for (const [index, stageName] of STAGES.entries()) {
    stages[stageName] = await LevelStage.create({
      levelId: level.id,
      code: `L${level.id}ST${index + 1}`,
      name: stageName,
      position: index + 1,
      classesCount: classesCounts[index] ?? null,
      description: null,
    })
  }
  return { level, stages }
}

async function bankSkill(organisationId: number, name: string) {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'legacy',
    sourceKey: `bank:${name}`,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name,
    description: null,
    passCriteria: 'Can do it',
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
}

async function schedule(
  schoolId: number,
  level: Level,
  stage: LevelStage,
  term: Term,
  curriculumClass: CurriculumClass,
  code: string,
  prerequisiteStageId: number | null = null
) {
  return SwimmingClass.create({
    schoolId,
    levelId: level.id,
    levelStageId: stage.id,
    prerequisiteStageId,
    termId: term.id,
    curriculumClassId: curriculumClass.id,
    code,
    name: curriculumClass.name,
    aim: null,
    assessmentGoals: null,
    weekday: 2,
    startTime: '17:00',
    durationMinutes: 45,
    location: 'Kumasi',
  })
}

/**
 * The prod shape: Intermediate's "Stroke room" and "Train room" stages, two
 * classes placed in each, the two followed by Transition and Survivor; an
 * Intermediate level (and a second level on the same curriculum) mirroring
 * those stages, with a scheduled class on each of the two stages.
 */
async function seed() {
  const organisation = await OrganisationFactory.create()
  const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
  const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()

  const curriculum = await Curriculum.create({
    organisationId: organisation.id,
    name: 'Intermediate',
  })
  const stages: Record<string, CurriculumStage> = {}
  for (const [index, name] of STAGES.entries()) {
    stages[name] = await CurriculumStage.create({
      curriculumId: curriculum.id,
      name,
      position: index + 1,
    })
  }

  const classes: Record<string, CurriculumClass> = {}
  for (const name of ['INT000', 'INT000b', 'INT001', 'INT001b', 'INT002', 'INT003']) {
    classes[name] = await CurriculumClass.create({
      organisationId: organisation.id,
      name,
      durationMinutes: 45,
    })
  }
  const place = async (stage: string, names: string[]) => {
    for (const [index, name] of names.entries()) {
      await CurriculumStageClass.create({
        curriculumId: curriculum.id,
        curriculumStageId: stages[stage].id,
        curriculumClassId: classes[name].id,
        position: index + 1,
      })
    }
  }
  await place('Stroke room', ['INT000', 'INT000b'])
  await place('Train room', ['INT001', 'INT001b'])
  await place('Transition', ['INT002'])
  await place('Survivor', ['INT003'])

  const freestyle = await bankSkill(organisation.id, 'Freestyle')
  const backstroke = await bankSkill(organisation.id, 'Backstroke')
  const turns = await bankSkill(organisation.id, 'Turns')
  const cover = async (stage: string, skills: SkillBankSkill[]) => {
    for (const [index, skill] of skills.entries()) {
      await db.table('curriculum_stage_skills').insert({
        curriculum_stage_id: stages[stage].id,
        skill_bank_skill_id: skill.id,
        position: index + 1,
        created_at: '2026-09-01 00:00:00',
      })
    }
  }
  await cover('Stroke room', [freestyle, backstroke])
  await cover('Train room', [backstroke, turns])

  const level = await makeLevel(program, curriculum, 'Intermediate', [4, 3, 2, null])
  const second = await makeLevel(program, curriculum, 'Intermediate Saturdays', [null, 3, 2, 2])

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

  const strokeClass = await schedule(
    school.id,
    level.level,
    level.stages['Stroke room'],
    term,
    classes.INT000,
    'ST01CL01'
  )
  const trainClass = await schedule(
    school.id,
    level.level,
    level.stages['Train room'],
    term,
    classes.INT001,
    'ST02CL01'
  )
  const transitionClass = await schedule(
    school.id,
    level.level,
    level.stages.Transition,
    term,
    classes.INT002,
    'ST03CL01',
    level.stages['Train room'].id
  )
  const secondTrainClass = await schedule(
    school.id,
    second.level,
    second.stages['Train room'],
    term,
    classes.INT001,
    'SA02CL01'
  )

  return {
    organisation,
    school,
    swimYear,
    term,
    curriculum,
    stages,
    classes,
    bank: { freestyle, backstroke, turns },
    level,
    second,
    strokeClass,
    trainClass,
    transitionClass,
    secondTrainClass,
  }
}

type Fixture = Awaited<ReturnType<typeof seed>>

async function enrol(fixture: Fixture) {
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
    dateOfBirth: DateTime.fromISO('2016-01-01'),
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  })
  return Enrollment.create({
    schoolId: fixture.school.id,
    levelId: fixture.level.level.id,
    swimYearId: fixture.swimYear.id,
    learnerId: learner.id,
    termId: fixture.term.id,
    status: EnrollmentStatus.ACTIVE,
    price: 600_000,
    currency: 'GHS',
    swimmingClassId: null,
  })
}

async function progress(enrollmentId: number, stage: LevelStage, status: string, position: number) {
  await db.table('enrollment_stages').insert({
    enrollment_id: enrollmentId,
    level_stage_id: stage.id,
    status,
    position,
    started_at: status === 'upcoming' ? null : '2026-09-0' + (position + 1),
    completed_at: status === 'completed' ? '2026-09-20' : null,
    created_at: '2026-09-01 00:00:00',
  })
}

async function stageNames(table: 'curriculum_stages' | 'level_stages', column: string, id: number) {
  const rows = await db.from(table).where(column, id).orderBy('position')
  return rows.map((row) => [row.name, row.position])
}

async function snapshot() {
  const result: Record<string, unknown[]> = {}
  for (const table of [
    'curriculum_stages',
    'curriculum_stage_classes',
    'curriculum_stage_skills',
    'level_stages',
    'level_stage_skills',
    'level_stage_activities',
    'swimming_classes',
    'class_skills',
    'lesson_activities',
    'enrollment_stages',
  ]) {
    result[table] = await db.from(table).orderBy('id')
  }
  return result
}

const merge = (fixture: Fixture, opts: { rename?: string; dryRun?: boolean } = {}) =>
  new CurriculumStageMergeService().merge(fixture.curriculum.name, 'Stroke room', 'train room', {
    rename: 'Stroke/Train Room',
    ...opts,
  })

test.group('CurriculumStageMergeService.merge', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('merges and renames the curriculum stage: A classes then B classes, skills deduped, stages renumbered', async ({
    assert,
  }) => {
    const fixture = await seed()
    const { curriculum, stages, classes, bank } = fixture

    const summary = await merge(fixture)

    assert.equal(summary.keptStageId, stages['Stroke room'].id)
    assert.equal(summary.deletedStageId, stages['Train room'].id)
    assert.isNull(await CurriculumStage.find(stages['Train room'].id))
    assert.deepEqual(await stageNames('curriculum_stages', 'curriculum_id', curriculum.id), [
      ['Stroke/Train Room', 1],
      ['Transition', 2],
      ['Survivor', 3],
    ])

    const placed = await db
      .from('curriculum_stage_classes')
      .where('curriculum_stage_id', stages['Stroke room'].id)
      .orderBy('position')
    assert.deepEqual(
      placed.map((row) => [row.curriculum_class_id, row.position]),
      [
        [classes.INT000.id, 1],
        [classes.INT000b.id, 2],
        [classes.INT001.id, 3],
        [classes.INT001b.id, 4],
      ]
    )
    assert.equal(summary.placementsMoved, 2)

    const skills = await db
      .from('curriculum_stage_skills')
      .where('curriculum_stage_id', stages['Stroke room'].id)
      .orderBy('position')
    assert.deepEqual(
      skills.map((row) => [row.skill_bank_skill_id, row.position]),
      [
        [bank.freestyle.id, 1],
        [bank.backstroke.id, 2],
        [bank.turns.id, 3],
      ]
    )
    assert.equal(summary.skillsMoved, 1)
    assert.equal(summary.skillsDeduplicated, 1)
  })

  test("merges and renames the level's stages too: classes count summed, stages renumbered", async ({
    assert,
  }) => {
    const fixture = await seed()
    const { level } = fixture

    await merge(fixture)

    assert.isNull(await LevelStage.find(level.stages['Train room'].id))
    assert.deepEqual(await stageNames('level_stages', 'level_id', level.level.id), [
      ['Stroke/Train Room', 1],
      ['Transition', 2],
      ['Survivor', 3],
    ])
    const kept = await LevelStage.findOrFail(level.stages['Stroke room'].id)
    assert.equal(kept.classesCount, 7)
    assert.equal(kept.code, level.stages['Stroke room'].code)
  })

  test('moves the scheduled classes and any prerequisite on stage B onto stage A', async ({
    assert,
  }) => {
    const fixture = await seed()
    const { level, strokeClass, trainClass, transitionClass } = fixture
    const keptId = level.stages['Stroke room'].id

    const summary = await merge(fixture)

    await strokeClass.refresh()
    await trainClass.refresh()
    await transitionClass.refresh()
    assert.equal(strokeClass.levelStageId, keptId)
    assert.equal(trainClass.levelStageId, keptId)
    assert.equal(trainClass.levelId, level.level.id)
    assert.equal(transitionClass.levelStageId, level.stages.Transition.id)
    assert.equal(transitionClass.prerequisiteStageId, keptId)
    const merged = summary.levels.find((row) => row.levelId === level.level.id)!
    assert.equal(merged.moved['swimming_classes.level_stage_id'], 1)
    assert.equal(merged.moved['swimming_classes.prerequisite_stage_id'], 1)
  })

  test("combines a learner's progress on both stages into one row, renumbered", async ({
    assert,
  }) => {
    const fixture = await seed()
    const { level } = fixture
    const enrolment = await enrol(fixture)
    await progress(enrolment.id, level.stages['Stroke room'], 'completed', 0)
    await progress(enrolment.id, level.stages['Train room'], 'current', 1)
    await progress(enrolment.id, level.stages.Transition, 'upcoming', 2)
    const other = await enrol(fixture)
    await progress(other.id, level.stages['Train room'], 'current', 0)

    const summary = await merge(fixture)

    const rows = await db
      .from('enrollment_stages')
      .where('enrollment_id', enrolment.id)
      .orderBy('position')
    assert.deepEqual(
      rows.map((row) => [row.level_stage_id, row.status, row.position]),
      [
        [level.stages['Stroke room'].id, 'current', 0],
        [level.stages.Transition.id, 'upcoming', 1],
      ]
    )
    assert.isNull(rows[0].completed_at)
    assert.equal(String(rows[0].started_at).slice(0, 10), '2026-09-01')

    const moved = await db.from('enrollment_stages').where('enrollment_id', other.id)
    assert.deepEqual(
      moved.map((row) => [row.level_stage_id, row.status, row.position]),
      [[level.stages['Stroke room'].id, 'current', 0]]
    )

    const merged = summary.levels.find((row) => row.levelId === level.level.id)!
    assert.equal(merged.deduplicated.enrollment_stages, 1)
    assert.equal(merged.moved.enrollment_stages, 1)
  })

  test("folds stage B's duplicate skills and drills into A's, re-pointing class skills and lesson drills", async ({
    assert,
  }) => {
    const fixture = await seed()
    const { level, trainClass, bank } = fixture
    const make = (stage: LevelStage, name: string) =>
      LevelStageSkill.create({
        levelStageId: stage.id,
        name,
        passCriteria: 'Can do it',
        description: null,
      })
    const keptFreestyle = await make(level.stages['Stroke room'], 'Freestyle')
    const keptKick = await LevelStageActivity.create({
      levelStageSkillId: keptFreestyle.id,
      name: 'Kick',
    })
    const dupFreestyle = await make(level.stages['Train room'], ' freestyle ')
    const dupKick = await LevelStageActivity.create({
      levelStageSkillId: dupFreestyle.id,
      name: 'KICK',
    })
    const breathing = await LevelStageActivity.create({
      levelStageSkillId: dupFreestyle.id,
      name: 'Breathing',
    })
    const turns = await make(level.stages['Train room'], 'Turns')

    const [classSkillId] = await db.table('class_skills').insert({
      swimming_class_id: trainClass.id,
      level_stage_skill_id: dupFreestyle.id,
      skill_bank_skill_id: bank.freestyle.id,
      created_at: '2026-09-01 00:00:00',
    })
    const lesson = await ClassLesson.create({
      swimmingClassId: trainClass.id,
      date: DateTime.fromISO('2026-09-08'),
    })
    const [drillId] = await db.table('lesson_activities').insert({
      class_lesson_id: lesson.id,
      level_stage_activity_id: dupKick.id,
      position: 1,
      created_at: '2026-09-01 00:00:00',
    })

    const summary = await merge(fixture)

    assert.isNull(await LevelStageSkill.find(dupFreestyle.id))
    assert.isNull(await LevelStageActivity.find(dupKick.id))
    await breathing.refresh()
    assert.equal(breathing.levelStageSkillId, keptFreestyle.id)
    await turns.refresh()
    assert.equal(turns.levelStageId, level.stages['Stroke room'].id)
    const classSkill = await db.from('class_skills').where('id', classSkillId).firstOrFail()
    assert.equal(classSkill.level_stage_skill_id, keptFreestyle.id)
    const drill = await db.from('lesson_activities').where('id', drillId).firstOrFail()
    assert.equal(drill.level_stage_activity_id, keptKick.id)

    const merged = summary.levels.find((row) => row.levelId === level.level.id)!
    assert.equal(merged.deduplicated.level_stage_skills, 1)
    assert.equal(merged.moved.level_stage_skills, 1)
    assert.equal(merged.moved['class_skills.level_stage_skill_id'], 1)
    assert.equal(merged.moved['lesson_activities.level_stage_activity_id'], 1)
  })

  test('merges the same stages of every level that follows the curriculum', async ({ assert }) => {
    const fixture = await seed()
    const { second, secondTrainClass } = fixture

    const summary = await merge(fixture)

    assert.deepEqual(
      summary.levels.map((row) => row.levelId),
      [fixture.level.level.id, second.level.id]
    )
    assert.deepEqual(await stageNames('level_stages', 'level_id', second.level.id), [
      ['Stroke/Train Room', 1],
      ['Transition', 2],
      ['Survivor', 3],
    ])
    await secondTrainClass.refresh()
    assert.equal(secondTrainClass.levelStageId, second.stages['Stroke room'].id)
    // Stroke room had no count on this level, so the merged stage has none.
    const kept = await LevelStage.findOrFail(second.stages['Stroke room'].id)
    assert.isNull(kept.classesCount)
  })

  test('refuses, changing nothing, when a stage name is missing', async ({ assert }) => {
    const fixture = await seed()
    await fixture.second.stages['Train room'].merge({ name: 'Training room' }).save()
    const before = await snapshot()

    const error = await new CurriculumStageMergeService()
      .merge('Intermediate', 'Stroke room', 'Train room', { rename: 'Stroke/Train Room' })
      .catch((caught) => caught)

    assert.instanceOf(error, CurriculumStageMergeException)
    assert.include(
      error.message,
      `Level "Intermediate Saturdays" (${fixture.second.level.id}) has no stage called "Train room"`
    )
    assert.deepEqual(await snapshot(), before)

    const missing = await new CurriculumStageMergeService()
      .merge(fixture.curriculum.id, 'Stroke room', 'Gym')
      .catch((caught) => caught)
    assert.instanceOf(missing, CurriculumStageMergeException)
    assert.include(
      missing.message,
      `Curriculum "Intermediate" (${fixture.curriculum.id}) has no stage called "Gym"`
    )

    const same = await new CurriculumStageMergeService()
      .merge(fixture.curriculum.id, 'Stroke room', ' stroke ROOM')
      .catch((caught) => caught)
    assert.instanceOf(same, CurriculumStageMergeException)
    assert.include(same.message, 'are the same stage')
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses when the new name belongs to another stage', async ({ assert }) => {
    const fixture = await seed()
    const before = await snapshot()

    const error = await merge(fixture, { rename: 'transition' }).catch((caught) => caught)

    assert.instanceOf(error, CurriculumStageMergeException)
    assert.include(error.message, 'already has another stage called "Transition"')
    assert.deepEqual(await snapshot(), before)
  })
})

test.group('curriculum:merge-stages command', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.timeout(20000)

  async function run(args: string[]) {
    const instance = await ace.create(MergeCurriculumStages, args)
    instance.ui.switchMode('raw')
    await instance.exec()
    const output = instance.ui.logger
      .getLogs()
      .map((entry) => entry.message)
      .join('\n')
    return { instance, output }
  }

  test('--dry-run reports the merge and writes nothing', async ({ assert }) => {
    const fixture = await seed()
    const before = await snapshot()

    const { instance, output } = await run([
      'Intermediate',
      'Stroke room',
      'Train room',
      '--rename=Stroke/Train Room',
      '--dry-run',
    ])

    assert.equal(instance.exitCode ?? 0, 0)
    assert.include(output, 'Dry run: nothing is saved.')
    assert.include(output, '1. Stroke/Train Room')
    assert.include(output, `Level "Intermediate" (${fixture.level.level.id})`)
    assert.deepEqual(await snapshot(), before)
  })

  test('merges for real, and reports a refusal with exit code 1', async ({ assert }) => {
    const fixture = await seed()

    const { instance } = await run([
      String(fixture.curriculum.id),
      'Stroke room',
      'Train room',
      '--rename=Stroke/Train Room',
    ])
    assert.equal(instance.exitCode ?? 0, 0)
    assert.deepEqual(
      await stageNames('curriculum_stages', 'curriculum_id', fixture.curriculum.id),
      [
        ['Stroke/Train Room', 1],
        ['Transition', 2],
        ['Survivor', 3],
      ]
    )

    const refused = await run(['Intermediate', 'Stroke room', 'Train room'])
    assert.equal(refused.instance.exitCode, 1)
    assert.include(refused.output, 'no stage called "Stroke room"')
  })
})
