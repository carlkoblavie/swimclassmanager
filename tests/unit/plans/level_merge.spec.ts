import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import MergeLevels from '../../../commands/merge_levels.js'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import type Program from '#models/program'
import type School from '#models/school'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import LevelStageSkill from '#models/level_stage_skill'
import LevelStageActivity from '#models/level_stage_activity'
import SchoolLevelSetting from '#models/school_level_setting'
import SwimYear from '#models/swim_year'
import type Term from '#models/term'
import Signup from '#models/signup'
import Enrollment from '#models/enrollment'
import Purchase from '#models/purchase'
import PurchaseItem from '#models/purchase_item'
import Plan from '#models/plan'
import EnrollmentPlan from '#models/enrollment_plan'
import CurriculumClass from '#models/curriculum_class'
import SwimmingClass from '#models/swimming_class'
import PlanBackfillService from '#services/plan_backfill_service'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import LevelMergeService from '#services/level_merge_service'
import LevelMergeException from '#exceptions/level_merge_exception'
import PlanRenameService from '#services/plan_rename_service'
import CustomerCatalogService from '#services/customer_catalog_service'
import { EnrollmentStatus } from '#values/enrollment_status'
import { seedBankSkill } from '#tests/helpers'

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

async function makeLevel(
  program: Program,
  name: string,
  stageNames: string[],
  overrides: Record<string, unknown> = {}
) {
  const level = await Level.create({
    programId: program.id,
    code: `LVL${Math.floor(Math.random() * 1_000_000)}`,
    name,
    ageGroup: '4-7',
    audience: 'child',
    description: `${name} level`,
    defaultFee: 600_000,
    capacity: 10,
    classesCount: 30,
    ...overrides,
  })
  const stages: LevelStage[] = []
  for (const [index, stageName] of stageNames.entries()) {
    stages.push(
      await LevelStage.create({
        levelId: level.id,
        code: `L${level.id}ST${index + 1}`,
        name: stageName,
        position: index + 1,
        classesCount: null,
        description: null,
      })
    )
  }
  return { level, stages }
}

async function makeLearner(schoolId: number, firstName: string) {
  const signup = await Signup.create({
    schoolId,
    contactName: 'Parent',
    contactEmail: `parent-${Math.random()}@example.com`,
    contactPhone: '0555000111',
    whatsapp: null,
    message: null,
  })
  const learner = await signup.related('learners').create({
    firstName,
    lastName: 'Mensah',
    dateOfBirth: DateTime.fromISO('2018-01-01'),
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  })
  return { signup, learner }
}

async function enrol(opts: {
  school: School
  level: Level
  swimYear: SwimYear
  term: Term
  price: number
  firstName: string
  learnerId?: number
  swimmingClassId?: number | null
}) {
  let learnerId = opts.learnerId
  let signupId: number
  if (learnerId === undefined) {
    const { signup, learner } = await makeLearner(opts.school.id, opts.firstName)
    learnerId = learner.id
    signupId = signup.id
  } else {
    const row = await db.from('learners').where('id', learnerId).firstOrFail()
    signupId = row.signup_id
  }
  const enrollment = await Enrollment.create({
    schoolId: opts.school.id,
    levelId: opts.level.id,
    swimYearId: opts.swimYear.id,
    learnerId,
    termId: opts.term.id,
    status: EnrollmentStatus.ACTIVE,
    price: opts.price,
    currency: 'GHS',
    swimmingClassId: opts.swimmingClassId ?? null,
  })
  const purchase = await Purchase.create({
    schoolId: opts.school.id,
    signupId,
    swimYearId: opts.swimYear.id,
    currency: 'GHS',
    status: 'paid',
    totalAmount: opts.price,
  })
  await PurchaseItem.create({
    purchaseId: purchase.id,
    enrollmentId: enrollment.id,
    learnerId,
    levelId: opts.level.id,
    levelName: opts.level.name,
    levelPublicId: opts.level.publicId!,
    amount: opts.price,
    currency: 'GHS',
  })
  return enrollment
}

async function makeClass(opts: {
  school: School
  level: Level
  stage: LevelStage
  term: Term
  curriculumClass: CurriculumClass
  code: string
  weekday?: number | null
  startTime?: string | null
}) {
  return SwimmingClass.create({
    schoolId: opts.school.id,
    levelId: opts.level.id,
    levelStageId: opts.stage.id,
    termId: opts.term.id,
    curriculumClassId: opts.curriculumClass.id,
    code: opts.code,
    name: opts.curriculumClass.name,
    aim: null,
    assessmentGoals: null,
    weekday: opts.weekday ?? null,
    startTime: opts.startTime ?? null,
    durationMinutes: 45,
    location: null,
  })
}

/**
 * A Gaia-shaped program: "Watersmart - Gaia Full" (Starter, Improver, Swimmer)
 * and "Watersmart - Gaia Half" (Starter, Improver), each with the plan the
 * deploy seeding gave it (legacy id = the level's public id), a priced school
 * setting, and one paid enrolment each.
 */
async function seedGaia() {
  const organisation = await OrganisationFactory.create()
  const school = await SchoolFactory.merge({ organisationId: organisation.id }).create()
  const program = await ProgramFactory.merge({ organisationId: organisation.id }).create()

  const full = await makeLevel(
    program,
    'Watersmart - Gaia Full',
    ['Starter', 'Improver', 'Swimmer'],
    {
      capacity: 10,
      defaultFee: 600_000,
    }
  )
  // Stage names differ in case and spacing on purpose: they still match.
  const half = await makeLevel(program, 'Watersmart - Gaia Half', [' starter', 'IMPROVER '], {
    capacity: 5,
    defaultFee: 340_000,
    classesCount: 20,
  })

  await SchoolLevelSetting.create({ schoolId: school.id, levelId: full.level.id, fee: 600_000 })
  await SchoolLevelSetting.create({ schoolId: school.id, levelId: half.level.id, fee: 340_000 })

  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: '2026/2027',
    startsOn: DateTime.fromISO('2026-09-01'),
    endsOn: DateTime.fromISO('2027-08-31'),
  })
  const term = await swimYear.related('terms').create({
    name: 'Cycle One',
    position: 1,
    startsOn: DateTime.fromISO('2026-09-01'),
    endsOn: DateTime.fromISO('2026-12-31'),
  })

  const fullEnrollment = await enrol({
    school,
    level: full.level,
    swimYear,
    term,
    price: 600_000,
    firstName: 'Kofi',
  })
  const halfEnrollment = await enrol({
    school,
    level: half.level,
    swimYear,
    term,
    price: 340_000,
    firstName: 'Ama',
  })

  await new PlanBackfillService().seedForDeploy(organisation.id)
  const fullPlan = await Plan.query().where('levelId', full.level.id).firstOrFail()
  const halfPlan = await Plan.query().where('levelId', half.level.id).firstOrFail()

  return {
    organisation,
    school,
    program,
    full,
    half,
    swimYear,
    term,
    fullEnrollment,
    halfEnrollment,
    fullPlan,
    halfPlan,
  }
}

async function snapshot() {
  const tables = [
    'levels',
    'level_stages',
    'level_stage_skills',
    'level_stage_activities',
    'enrollments',
    'enrollment_stages',
    'plans',
    'purchase_items',
    'school_level_settings',
    'swimming_classes',
    'class_lessons',
    'class_skills',
    'lesson_activities',
  ]
  const result: Record<string, unknown[]> = {}
  for (const table of tables) {
    result[table] = await db.from(table).orderBy('id')
  }
  return result
}

test.group('LevelMergeService.merge', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('a Half enrolment ends on the Full level with its Half plan and price unchanged', async ({
    assert,
  }) => {
    const { full, half, halfEnrollment, halfPlan, fullPlan } = await seedGaia()

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {
      rename: 'Watersmart',
    })

    await halfEnrollment.refresh()
    assert.equal(halfEnrollment.levelId, full.level.id)
    assert.equal(halfEnrollment.price, 340_000)

    const enrollmentPlan = await EnrollmentPlan.query()
      .where('enrollmentId', halfEnrollment.id)
      .firstOrFail()
    assert.equal(enrollmentPlan.planId, halfPlan.id)
    assert.equal(enrollmentPlan.price, 340_000)
    assert.equal(enrollmentPlan.lessonsAllowed, 20)

    await halfPlan.refresh()
    assert.equal(halfPlan.levelId, full.level.id)
    assert.equal(halfPlan.legacyLevelPublicId, half.level.publicId)
    assert.equal(halfPlan.defaultFee, 340_000)
    await fullPlan.refresh()
    assert.equal(fullPlan.levelId, full.level.id)

    const purchaseItem = await PurchaseItem.query()
      .where('enrollmentId', halfEnrollment.id)
      .firstOrFail()
    assert.equal(purchaseItem.levelId, full.level.id)
    // The receipt keeps what was bought.
    assert.equal(purchaseItem.levelName, 'Watersmart - Gaia Half')
    assert.equal(purchaseItem.levelPublicId, half.level.publicId)

    await full.level.refresh()
    assert.equal(full.level.name, 'Watersmart')
    assert.equal(full.level.capacity, 15)

    // The Half level and its stages are gone.
    assert.isNull(await Level.find(half.level.id))
    assert.lengthOf(
      await LevelStage.query().whereIn(
        'id',
        half.stages.map((s) => s.id)
      ),
      0
    )
    assert.lengthOf(await LevelStage.query().where('levelId', full.level.id), 3)

    // The school keeps the Full level's own setting; the Half one is dropped.
    const settings = await SchoolLevelSetting.query().orderBy('id')
    assert.lengthOf(settings, 1)
    assert.equal(settings[0].levelId, full.level.id)
    assert.equal(settings[0].fee, 600_000)

    assert.deepEqual(summary.deletedLevelIds, [half.level.id])
    assert.equal(summary.intoLevelId, full.level.id)
    assert.equal(summary.levelName, 'Watersmart')
    assert.equal(summary.capacity, 15)
    assert.equal(summary.moved['enrollments'], 1)
    assert.equal(summary.moved['plans'], 1)
    assert.equal(summary.moved['purchase_items'], 1)
    assert.equal(summary.deduplicated['school_level_settings'], 1)
  })

  test('capacity is null when any merged level has no capacity', async ({ assert }) => {
    const { full, half } = await seedGaia()
    await Level.query().where('id', half.level.id).update({ capacity: null })

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {})

    await full.level.refresh()
    assert.isNull(full.level.capacity)
    assert.isNull(summary.capacity)
    // No rename asked: the name stays.
    assert.equal(full.level.name, 'Watersmart - Gaia Full')
  })

  test('a school setting moves when the target level has none for that school', async ({
    assert,
  }) => {
    const { full, half, school } = await seedGaia()
    await SchoolLevelSetting.query().where('levelId', full.level.id).delete()

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {})

    const settings = await SchoolLevelSetting.query().where('schoolId', school.id)
    assert.lengthOf(settings, 1)
    assert.equal(settings[0].levelId, full.level.id)
    assert.equal(settings[0].fee, 340_000)
    assert.equal(summary.moved['school_level_settings'], 1)
  })

  test('stage progress is remapped by stage name', async ({ assert }) => {
    const { full, half, halfEnrollment } = await seedGaia()
    const t = now()
    await db.table('enrollment_stages').multiInsert([
      {
        enrollment_id: halfEnrollment.id,
        level_stage_id: half.stages[0].id,
        status: 'completed',
        position: 1,
        created_at: t,
        updated_at: t,
      },
      {
        enrollment_id: halfEnrollment.id,
        level_stage_id: half.stages[1].id,
        status: 'current',
        position: 2,
        created_at: t,
        updated_at: t,
      },
    ])

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {})

    const rows = await db
      .from('enrollment_stages')
      .where('enrollment_id', halfEnrollment.id)
      .orderBy('position')
    assert.deepEqual(
      rows.map((row) => [row.level_stage_id, row.status]),
      [
        [full.stages[0].id, 'completed'],
        [full.stages[1].id, 'current'],
      ]
    )
    assert.equal(summary.moved['enrollment_stages'], 2)
  })

  test("the Half level's old public id still buys the Half plan on the merged level", async ({
    assert,
  }) => {
    const { full, half, halfPlan, school } = await seedGaia()

    await new LevelMergeService().merge(full.level.id, [half.level.id], { rename: 'Watersmart' })

    const resolved = await new PlanCatalogLookup().resolve(school, [
      half.level.publicId!,
      full.level.publicId!,
    ])
    const halfEntry = resolved.get(half.level.publicId!)
    assert.exists(halfEntry)
    assert.equal(halfEntry!.plan.id, halfPlan.id)
    assert.equal(halfEntry!.level.id, full.level.id)
    assert.equal(halfEntry!.fee, 340_000)
    assert.equal(halfEntry!.lessonsPerCycle, 20)

    const fullEntry = resolved.get(full.level.publicId!)
    assert.equal(fullEntry!.level.id, full.level.id)
    assert.equal(fullEntry!.fee, 600_000)
  })

  test('after a merge and rename, the catalogue shows "Level · Plan" with new lessons and unchanged fees/public ids', async ({
    assert,
  }) => {
    const { full, half, fullPlan, halfPlan, school } = await seedGaia()

    await new LevelMergeService().merge(full.level.id, [half.level.id], { rename: 'Watersmart' })
    await new PlanRenameService().rename([
      { planId: fullPlan.id, name: 'Full', lessonsPerCycle: 30 },
      { planId: halfPlan.id, name: 'Half', lessonsPerCycle: 20 },
    ])

    const result = await new CustomerCatalogService(new PlanCatalogLookup()).plansFor(school)
    const programCard = result.programs[0]
    const byPublicId = new Map(programCard.levels.map((entry) => [entry.publicId, entry]))

    const fullCard = byPublicId.get(full.level.publicId!)
    assert.exists(fullCard)
    assert.equal(fullCard!.name, 'Watersmart · Full')
    assert.equal(fullCard!.lessonsToComplete, 30)
    assert.equal(fullCard!.fee.raw, 600_000)

    // The Half plan's old (legacy level) public id still resolves, unchanged.
    const halfCard = byPublicId.get(half.level.publicId!)
    assert.exists(halfCard)
    assert.equal(halfCard!.name, 'Watersmart · Half')
    assert.equal(halfCard!.lessonsToComplete, 20)
    assert.equal(halfCard!.fee.raw, 340_000)

    const planNames = programCard.plans.map((plan) => plan.name).sort()
    assert.deepEqual(planNames, ['Watersmart · Full', 'Watersmart · Half'])
  })

  test('refuses when a learner would have two enrolments in the merged level for one year', async ({
    assert,
  }) => {
    const { full, half, school, swimYear, term, fullEnrollment } = await seedGaia()
    await enrol({
      school,
      level: half.level,
      swimYear,
      term,
      price: 340_000,
      firstName: 'Kofi',
      learnerId: fullEnrollment.learnerId,
    })
    const before = await snapshot()

    const error = await new LevelMergeService()
      .merge(full.level.id, [half.level.id], { rename: 'Watersmart' })
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, LevelMergeException)
    assert.include(error.message, 'Kofi Mensah')
    assert.include(error.message, 'two enrolments')
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses when a from-stage has no same-named stage in the target, and changes nothing', async ({
    assert,
  }) => {
    const { full, half } = await seedGaia()
    await LevelStage.create({
      levelId: half.level.id,
      code: 'HALFDIVE',
      name: 'Diver',
      position: 3,
      classesCount: null,
      description: null,
    })
    const before = await snapshot()

    const error = await new LevelMergeService()
      .merge(full.level.id, [half.level.id], {})
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, LevelMergeException)
    assert.include(error.message, 'Diver')
    assert.include(error.message, 'Watersmart - Gaia Half')
    assert.deepEqual(await snapshot(), before)
  })

  test('refuses to merge a level into itself or across programs', async ({ assert }) => {
    const { full, half, organisation } = await seedGaia()
    const otherProgram = await ProgramFactory.merge({ organisationId: organisation.id }).create()
    const other = await makeLevel(otherProgram, 'Elsewhere', ['Starter'])

    await assert.rejects(
      () => new LevelMergeService().merge(full.level.id, [full.level.id, half.level.id], {}),
      /into itself/
    )
    await assert.rejects(
      () => new LevelMergeService().merge(full.level.id, [other.level.id], {}),
      /another program/
    )
    await assert.rejects(
      () => new LevelMergeService().merge(full.level.id, [999_999], {}),
      /999999/
    )
  })

  test('stage content that duplicates the target is folded in; new content moves over', async ({
    assert,
  }) => {
    const { organisation, school, full, half, term } = await seedGaia()

    // Full Starter: "Bubbles" with drill "Blow bubbles".
    const fullBubbles = await LevelStageSkill.create({
      levelStageId: full.stages[0].id,
      name: 'Bubbles',
      passCriteria: 'Blows bubbles',
      description: null,
    })
    const fullBlow = await LevelStageActivity.create({
      levelStageSkillId: fullBubbles.id,
      name: 'Blow bubbles',
      description: null,
      applicationNotes: null,
    })
    // Half Starter: the same skill and drill (different case), one new drill
    // under it, and one new skill.
    const halfBubbles = await LevelStageSkill.create({
      levelStageId: half.stages[0].id,
      name: ' bubbles ',
      passCriteria: 'Blows bubbles',
      description: null,
    })
    const halfBlow = await LevelStageActivity.create({
      levelStageSkillId: halfBubbles.id,
      name: 'BLOW BUBBLES',
      description: null,
      applicationNotes: null,
    })
    const halfKick = await LevelStageActivity.create({
      levelStageSkillId: halfBubbles.id,
      name: 'Kick and blow',
      description: null,
      applicationNotes: null,
    })
    const halfFloat = await LevelStageSkill.create({
      levelStageId: half.stages[0].id,
      name: 'Front float',
      passCriteria: 'Floats',
      description: null,
    })

    // A Half class (its own curriculum class) uses the duplicate skill and drill.
    const curriculumClass = await CurriculumClass.create({
      organisationId: organisation.id,
      name: 'Water Confidence WTS001',
      durationMinutes: 45,
      mainObjective: 'Confidence',
    })
    const halfClass = await makeClass({
      school,
      level: half.level,
      stage: half.stages[0],
      term,
      curriculumClass,
      code: 'HALF01',
    })
    const bankSkill = await seedBankSkill(organisation.id, halfBubbles)
    const t = now()
    await db.table('class_skills').insert({
      swimming_class_id: halfClass.id,
      level_stage_skill_id: halfBubbles.id,
      skill_bank_skill_id: bankSkill.id,
      created_at: t,
      updated_at: t,
    })
    const [lessonId] = await db.table('class_lessons').insert({
      swimming_class_id: halfClass.id,
      date: '2026-10-03',
      created_at: t,
      updated_at: t,
    })
    await db.table('lesson_activities').insert({
      class_lesson_id: lessonId,
      level_stage_activity_id: halfBlow.id,
      position: 1,
      created_at: t,
      updated_at: t,
    })

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {})

    // Duplicates dropped and their uses re-pointed at the target's rows.
    assert.isNull(await LevelStageSkill.find(halfBubbles.id))
    assert.isNull(await LevelStageActivity.find(halfBlow.id))
    const classSkill = await db
      .from('class_skills')
      .where('swimming_class_id', halfClass.id)
      .first()
    assert.equal(classSkill.level_stage_skill_id, fullBubbles.id)
    const lessonActivity = await db
      .from('lesson_activities')
      .where('class_lesson_id', lessonId)
      .first()
    assert.equal(lessonActivity.level_stage_activity_id, fullBlow.id)

    // New content moved under the matching target rows.
    await halfKick.refresh()
    assert.equal(halfKick.levelStageSkillId, fullBubbles.id)
    await halfFloat.refresh()
    assert.equal(halfFloat.levelStageId, full.stages[0].id)

    // The class itself moved to the Full level's Starter stage.
    await halfClass.refresh()
    assert.equal(halfClass.levelId, full.level.id)
    assert.equal(halfClass.levelStageId, full.stages[0].id)

    assert.equal(summary.deduplicated['level_stage_skills'], 1)
    assert.equal(summary.deduplicated['level_stage_activities'], 1)
    assert.equal(summary.moved['level_stage_skills'], 1)
    assert.equal(summary.moved['level_stage_activities'], 1)
    assert.equal(summary.moved['swimming_classes'], 1)
    assert.equal(summary.moved['class_skills.level_stage_skill_id'], 1)
    assert.equal(summary.moved['lesson_activities.level_stage_activity_id'], 1)
  })

  test('a from-level class that duplicates a target class (same curriculum class and cycle) is folded into it', async ({
    assert,
  }) => {
    const { organisation, school, full, half, term, swimYear } = await seedGaia()
    const curriculumClass = await CurriculumClass.create({
      organisationId: organisation.id,
      name: 'Water Confidence WTS001',
      durationMinutes: 45,
      mainObjective: 'Confidence',
    })
    const fullClass = await makeClass({
      school,
      level: full.level,
      stage: full.stages[0],
      term,
      curriculumClass,
      code: 'FULL01',
      weekday: 5,
      startTime: '15:30',
    })
    // Unscheduled duplicate on Half, with a lesson and a learner placed in it.
    const halfClass = await makeClass({
      school,
      level: half.level,
      stage: half.stages[0],
      term,
      curriculumClass,
      code: 'HALF01',
    })
    const placed = await enrol({
      school,
      level: half.level,
      swimYear,
      term,
      price: 340_000,
      firstName: 'Esi',
      swimmingClassId: halfClass.id,
    })
    const t = now()
    const [lessonId] = await db.table('class_lessons').insert({
      swimming_class_id: halfClass.id,
      date: '2026-10-03',
      created_at: t,
      updated_at: t,
    })

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {})

    assert.isNull(await SwimmingClass.find(halfClass.id))
    await placed.refresh()
    assert.equal(placed.swimmingClassId, fullClass.id)
    const lesson = await db.from('class_lessons').where('id', lessonId).first()
    assert.equal(lesson.swimming_class_id, fullClass.id)
    await fullClass.refresh()
    assert.equal(fullClass.weekday, 5)
    assert.equal(summary.deduplicated['swimming_classes'], 1)
  })

  test('refuses to fold duplicate classes that run at different times', async ({ assert }) => {
    const { organisation, school, full, half, term } = await seedGaia()
    const curriculumClass = await CurriculumClass.create({
      organisationId: organisation.id,
      name: 'Water Confidence WTS001',
      durationMinutes: 45,
      mainObjective: 'Confidence',
    })
    await makeClass({
      school,
      level: full.level,
      stage: full.stages[0],
      term,
      curriculumClass,
      code: 'FULL01',
      weekday: 5,
      startTime: '15:30',
    })
    await makeClass({
      school,
      level: half.level,
      stage: half.stages[0],
      term,
      curriculumClass,
      code: 'HALF01',
      weekday: 6,
      startTime: '09:00',
    })
    const before = await snapshot()

    const error = await new LevelMergeService()
      .merge(full.level.id, [half.level.id], {})
      .then(() => null)
      .catch((caught) => caught)

    assert.instanceOf(error, LevelMergeException)
    assert.include(error.message, 'HALF01')
    assert.deepEqual(await snapshot(), before)
  })

  test('a dry run reports the summary and writes nothing', async ({ assert }) => {
    const { full, half } = await seedGaia()
    const before = await snapshot()

    const summary = await new LevelMergeService().merge(full.level.id, [half.level.id], {
      rename: 'Watersmart',
      dryRun: true,
    })

    assert.deepEqual(summary.deletedLevelIds, [half.level.id])
    assert.equal(summary.moved['enrollments'], 1)
    assert.deepEqual(await snapshot(), before)
  })
})

test.group('levels:merge command', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.timeout(20000)

  async function run(args: string[]) {
    const command = await ace.create(MergeLevels, args)
    command.ui.switchMode('raw')
    await command.exec()
    const output = command.ui.logger
      .getLogs()
      .map((entry) => entry.message)
      .join('\n')
    return { command, output }
  }

  test('--dry-run prints the summary and saves nothing', async ({ assert }) => {
    const { full, half } = await seedGaia()

    const { command, output } = await run([
      String(full.level.id),
      String(half.level.id),
      '--rename=Watersmart',
      '--dry-run',
    ])

    assert.equal(command.exitCode ?? 0, 0)
    assert.include(output, 'Dry run')
    assert.include(output, 'enrollments')
    assert.include(output, `deleted: ${half.level.id}`)
    assert.exists(await Level.find(half.level.id))
    await full.level.refresh()
    assert.equal(full.level.name, 'Watersmart - Gaia Full')
  })

  test('merges, and reports a refusal with exit code 1', async ({ assert }) => {
    const { full, half } = await seedGaia()

    const { output } = await run([
      String(full.level.id),
      String(half.level.id),
      '--rename=Watersmart',
    ])
    assert.include(output, 'Merged')
    assert.isNull(await Level.find(half.level.id))

    const { command, output: refusal } = await run([String(full.level.id), String(half.level.id)])
    assert.equal(command.exitCode, 1)
    assert.include(refusal, String(half.level.id))
  })
})
