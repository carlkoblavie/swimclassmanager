import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import LessonActivity from '#models/lesson_activity'
import SwimYear from '#models/swim_year'
import SwimmingClass from '#models/swimming_class'
import SchoolActivity from '#models/school_activity'
import SkillBankSkill from '#models/skill_bank_skill'
import ClassSeriesAuthoringService from '#services/class_series_authoring_service'
import LessonSlotService from '#services/lesson_slot_service'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import { storeClassLessonValidator } from '#validators/swimming_class'
import { seedRoles, joinSchool, seedCurriculum } from '#tests/helpers'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import { RoleName } from '#values/role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

type AssertSubset = {
  fail(message?: string): never
  equal(actual: unknown, expected: unknown): void
}

async function expectAuthoringError(
  assert: AssertSubset,
  callback: () => Promise<unknown>,
  expectedMessage: string
) {
  try {
    await callback()
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error
    }

    assert.equal(error.message, expectedMessage)
    return
  }

  assert.fail('Expected class authoring to fail')
}

async function setupContext() {
  const manager = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
  await joinSchool(manager, school, RoleName.ADMINISTRATOR)
  const curriculum = await seedCurriculum({ organisationId: school.organisationId })
  const bankSkill = await SkillBankSkill.create({
    organisationId: school.organisationId,
    sourceType: 'legacy',
    sourceKey: `level_stage_skill:${curriculum.skill.id}`,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name: curriculum.skill.name,
    description: curriculum.skill.description,
    passCriteria: curriculum.skill.passCriteria,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })

  // From the fixed 2026 dates the window tests use through a year past today, so lessons
  // planned after today still fall in the term.
  const endsOn = DateTime.now().plus({ years: 1 }).endOf('year').startOf('day')
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: '2026',
    startsOn: DateTime.fromISO('2026-01-01'),
    endsOn,
  })
  const term = await swimYear.related('terms').create({
    name: 'Term 1',
    position: 1,
    startsOn: DateTime.fromISO('2026-01-01'),
    endsOn,
  })

  // A class instance on the curriculum stage with the bank skill, and no schedule yet.
  const createClass = async (name = 'Evening squad'): Promise<SwimmingClass> => {
    const created = await SwimmingClassFactory.merge({
      schoolId: school.id,
      levelId: curriculum.level.id,
      levelStageId: curriculum.stage.id,
      termId: term.id,
      name,
      weekday: null,
      startTime: null,
      durationMinutes: 45,
      maxLessons: 5,
    }).create()
    await created
      .related('classSkills')
      .create({ skillBankSkillId: bankSkill.id, levelStageSkillId: curriculum.skill.id })
    return created
  }

  // Classes are created without a schedule; simulate scheduling a class so the
  // (deferred) lesson planner can run against it.
  const scheduleClass = async (id: number): Promise<SwimmingClass> => {
    const scheduled = await SwimmingClass.findOrFail(id)
    scheduled.weekday = 1
    await scheduled.save()
    return scheduled
  }

  return { manager, school, ...curriculum, bankSkill, term, createClass, scheduleClass }
}

test.group('Class series authoring service', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('lessons cannot be planned until a class is scheduled', async ({ assert }) => {
    const { createClass } = await setupContext()
    const created = await createClass()

    await expectAuthoringError(
      assert,
      () =>
        new ClassSeriesAuthoringService().planLesson(created, {
          objectives: ['Cannot plan before the class has a schedule.'],
        }),
      'Set this class’s schedule before planning lessons.'
    )
  })

  test('generates empty lessons for selected weekdays without duplicating dates', async ({
    assert,
  }) => {
    const { createClass } = await setupContext()
    const created = await createClass()
    await ClassLesson.create({
      swimmingClassId: created.id,
      date: DateTime.fromISO('2026-09-15'),
      objectives: null,
      notes: null,
      observation: null,
      concludedAt: null,
    })

    const lessons = await new LessonSlotService().generate(created, {
      termId: created.termId!,
      startDate: DateTime.fromISO('2026-09-14'),
      endDate: DateTime.fromISO('2026-09-21'),
      startTime: '17:00',
      weekdays: [1, 2],
    })

    assert.equal(lessons.length, 2)
    const scheduled = await SwimmingClass.findOrFail(created.id)
    assert.equal(scheduled.weekday, 1)
    assert.equal(scheduled.startTime, '17:00')
    const dates = (
      await ClassLesson.query().where('swimmingClassId', created.id).orderBy('date')
    ).map((lesson) => lesson.date.toISODate())
    assert.deepEqual(dates, ['2026-09-14', '2026-09-15', '2026-09-21'])
  })

  test('scheduled lessons take the class goals as objectives and save activities without any', async ({
    assert,
  }) => {
    const { school, createClass } = await setupContext()
    const created = await createClass()
    // Inserted out of order: objectives follow the goals' positions, not insertion order.
    await db.table('curriculum_class_goals').multiInsert([
      {
        curriculum_class_id: created.curriculumClassId,
        text: 'Glide',
        position: 2,
        created_at: new Date(),
      },
      {
        curriculum_class_id: created.curriculumClassId,
        text: 'Float',
        position: 1,
        created_at: new Date(),
      },
    ])

    const [lesson] = await new LessonSlotService().generate(created, {
      termId: created.termId!,
      startDate: DateTime.now().plus({ days: 7 }).startOf('week'),
      endDate: DateTime.now().plus({ days: 7 }).startOf('week'),
      startTime: '17:00',
      weekdays: [1],
    })
    assert.equal(lesson.objectives, 'Float\nGlide')

    // The lesson form sends no objectives; saving must keep them and store the activity.
    const bank = await new SchoolActivityBankService().forOrganisation(school.organisationId)
    const payload = await storeClassLessonValidator.validate({
      schoolActivityIds: [bank[0].activities[0].id],
      schoolActivityDurations: [10],
    })
    await new ClassSeriesAuthoringService().updateLesson(lesson, payload)

    const saved = await ClassLesson.query()
      .where('id', lesson.id)
      .preload('lessonActivities')
      .firstOrFail()
    assert.equal(saved.objectives, 'Float\nGlide')
    assert.equal(saved.lessonActivities.length, 1)
  })

  test("the level's lesson cap applies per term", async ({ assert }) => {
    const { school, level, createClass } = await setupContext()
    level.merge({ classesCount: 2 })
    await level.save()
    const nextYear = await SwimYear.create({
      schoolId: school.id,
      name: '2027',
      startsOn: DateTime.fromISO('2027-01-01'),
      endsOn: DateTime.fromISO('2027-12-31'),
    })
    const termTwo = await nextYear.related('terms').create({
      name: 'Term 1 2027',
      position: 1,
      startsOn: DateTime.fromISO('2027-01-01'),
      endsOn: DateTime.fromISO('2027-06-30'),
    })
    const service = new LessonSlotService()

    // Term 1 fills the Level's two lessons.
    const first = await createClass('Term one squad')
    await service.generate(first, {
      termId: first.termId!,
      startDate: DateTime.fromISO('2026-09-14'),
      endDate: DateTime.fromISO('2026-09-15'),
      startTime: '17:00',
      weekdays: [1, 2],
    })

    // Term 2 starts its own count of two.
    const second = await createClass('Term two squad')
    const lessons = await service.generate(second, {
      termId: termTwo.id,
      startDate: DateTime.fromISO('2027-01-04'),
      endDate: DateTime.fromISO('2027-01-05'),
      startTime: '17:00',
      weekdays: [1, 2],
    })
    assert.equal(lessons.length, 2)

    await expectAuthoringError(
      assert,
      () =>
        service.generate(second, {
          termId: termTwo.id,
          startDate: DateTime.fromISO('2027-01-11'),
          endDate: DateTime.fromISO('2027-01-11'),
          startTime: '17:00',
          weekdays: [1],
        }),
      'This level can only have 2 lessons a term.'
    )
  })

  test('copying activities rejects lessons that are not empty', async ({ assert }) => {
    const { activity, createClass } = await setupContext()
    const created = await createClass()
    const source = await ClassLesson.create({
      swimmingClassId: created.id,
      date: DateTime.fromISO('2026-09-14'),
    })
    const target = await ClassLesson.create({
      swimmingClassId: created.id,
      date: DateTime.fromISO('2026-09-21'),
    })
    await LessonActivity.create({
      classLessonId: source.id,
      levelStageActivityId: activity.id,
      position: 1,
    })
    await LessonActivity.create({
      classLessonId: target.id,
      levelStageActivityId: activity.id,
      position: 1,
    })

    await expectAuthoringError(
      assert,
      () => new ClassSeriesAuthoringService().copyLessonActivities(source, [target.id]),
      'Activities can only be copied into empty lessons.'
    )
  })

  test('planning a lesson with legacy activityIds writes no curriculum activity rows', async ({
    assert,
  }) => {
    const { activity, createClass, scheduleClass } = await setupContext()
    const created = await createClass()
    const scheduled = await scheduleClass(created.id)
    // Legacy curriculum activities are no longer accepted: the field is dropped on validation.
    const data = await storeClassLessonValidator.validate({
      objectives: ['Plan without legacy curriculum activities.'],
      activityIds: [activity.id],
    })

    const lesson = await new ClassSeriesAuthoringService().planLesson(scheduled, data)

    const legacyRows = await LessonActivity.query()
      .where('classLessonId', lesson.id)
      .whereNotNull('levelStageActivityId')
    assert.lengthOf(legacyRows, 0)
  })

  test('school activity bank items can be planned with lesson objectives', async ({ assert }) => {
    const { school, createClass, scheduleClass } = await setupContext()
    const created = await createClass()
    const scheduled = await scheduleClass(created.id)
    const bank = await new SchoolActivityBankService().forOrganisation(school.organisationId)
    const activity = bank[0].activities[0]

    const lesson = await new ClassSeriesAuthoringService().planLesson(scheduled, {
      objectives: ['Float calmly and return to the wall.'],
      equipment: ['Kickboards x6', 'Lane rope'],
      schoolActivityIds: [activity.id, activity.id],
      schoolActivityDurations: [9, 4],
      schoolActivityLedBys: [LessonActivityLeader.LEARNER, LessonActivityLeader.INSTRUCTOR],
    })
    await lesson.load('lessonActivities')

    assert.equal(lesson.objectives, 'Float calmly and return to the wall.')
    assert.equal(lesson.equipment, JSON.stringify(['Kickboards x6', 'Lane rope']))
    assert.equal(lesson.lessonActivities[0].schoolActivityId, activity.id)
    assert.equal(lesson.lessonActivities[0].activityName, activity.name)
    assert.equal(lesson.lessonActivities[0].categoryName, bank[0].name)
    assert.equal(lesson.lessonActivities[0].durationMinutes, 9)
    assert.equal(lesson.lessonActivities[0].ledBy, LessonActivityLeader.LEARNER)
    assert.equal(lesson.lessonActivities[1].schoolActivityId, activity.id)
    assert.equal(lesson.lessonActivities[1].durationMinutes, 4)
    assert.equal(lesson.lessonActivities[1].ledBy, LessonActivityLeader.INSTRUCTOR)
  })

  test('custom lesson activities are added to the school activity bank', async ({ assert }) => {
    const { school, createClass, scheduleClass } = await setupContext()
    const created = await createClass()
    const scheduled = await scheduleClass(created.id)
    const bank = await new SchoolActivityBankService().forOrganisation(school.organisationId)
    const category = bank[0]

    const lesson = await new ClassSeriesAuthoringService().planLesson(scheduled, {
      objectives: ['Add a custom activity from the lesson planner.'],
      customActivityNames: ['Wall balance float'],
      customActivityCategoryIds: [category.id],
      customActivityDurations: [7],
      customActivityLedBys: [LessonActivityLeader.INSTRUCTOR],
    })
    await lesson.load('lessonActivities')
    const activity = await SchoolActivity.findByOrFail('name', 'Wall balance float')

    assert.equal(activity.organisationId, school.organisationId)
    assert.equal(activity.schoolActivityCategoryId, category.id)
    assert.equal(activity.durationMinutes, 7)
    assert.equal(lesson.lessonActivities[0].schoolActivityId, activity.id)
    assert.equal(lesson.lessonActivities[0].activityName, 'Wall balance float')
    assert.equal(lesson.lessonActivities[0].durationMinutes, 7)
  })

  test('school activity bank items must match the class curriculum skills', async ({ assert }) => {
    const { school, createClass, scheduleClass } = await setupContext()
    const created = await createClass()
    const scheduled = await scheduleClass(created.id)
    const bank = await new SchoolActivityBankService().forOrganisation(school.organisationId)
    const category = bank[0]
    const otherCurriculum = await seedCurriculum({
      program: 'Adult Program',
      level: 'Adult Beginner',
      stage: 'Adult Stage',
      skill: 'Adult Treading',
      activity: 'Adult Deep Water Tread',
    })
    const kick = await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'custom',
      sourceKey: null,
      sourceVersion: null,
      family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
      name: 'Flutter kick',
      description: null,
      passCriteria: 'Kicks from the hips',
      position: 2,
      isActive: true,
      createdByUserId: null,
    })
    const treading = await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'custom',
      sourceKey: null,
      sourceVersion: null,
      family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
      name: 'Treading water',
      description: null,
      passCriteria: 'Treads for 30 seconds',
      position: 3,
      isActive: true,
      createdByUserId: null,
    })
    const curriculumClass = await scheduled.related('curriculumClass').query().firstOrFail()
    await curriculumClass.related('skills').attach([kick.id])

    const activityFor = (name: string, tags: Partial<SchoolActivity> = {}) =>
      SchoolActivity.create({
        organisationId: school.organisationId,
        schoolActivityCategoryId: category.id,
        name,
        focusArea: null,
        ledBy: LessonActivityLeader.INSTRUCTOR,
        description: `${name} description`,
        equipment: null,
        safetyNotes: null,
        successCue: null,
        progressionEasier: null,
        progressionHarder: null,
        durationMinutes: 10,
        position: 99,
        isActive: true,
        ...tags,
      })
    // Another Level's stage tags, but no skill tags: in scope.
    const otherStage = await activityFor('Other stage float', {
      levelId: otherCurriculum.level.id,
      levelStageId: otherCurriculum.stage.id,
    })
    const treadingDrill = await activityFor('Adult-only treading drill')
    await db.table('school_activity_skill_bank_skills').insert({
      school_activity_id: treadingDrill.id,
      skill_bank_skill_id: treading.id,
    })

    await expectAuthoringError(
      assert,
      () =>
        new ClassSeriesAuthoringService().planLesson(scheduled, {
          objectives: ['Keep activities in scope for this class.'],
          schoolActivityIds: [treadingDrill.id],
        }),
      'A selected activity bank item does not match this class curriculum.'
    )

    const lesson = await new ClassSeriesAuthoringService().planLesson(scheduled, {
      objectives: ['Untagged activities are always in scope.'],
      schoolActivityIds: [otherStage.id],
    })
    await lesson.load('lessonActivities')
    assert.equal(lesson.lessonActivities[0].schoolActivityId, otherStage.id)
  })

  test("lesson planning stops at the level's classes count", async ({ assert }) => {
    const { level, createClass, scheduleClass } = await setupContext()
    level.merge({ classesCount: 1 })
    await level.save()

    const created = await createClass()
    const scheduled = await scheduleClass(created.id)

    // First lesson fills the one-lesson allowance.
    await new ClassSeriesAuthoringService().planLesson(scheduled, {
      objectives: ['The single allowed lesson.'],
    })

    await expectAuthoringError(
      assert,
      () =>
        new ClassSeriesAuthoringService().planLesson(scheduled, {
          objectives: ['This should fail before creating another lesson.'],
        }),
      'This level already has all 1 lesson it allows this term.'
    )
  })

  test('shares a level lesson allowance across classes', async ({ assert }) => {
    const { level, createClass, scheduleClass } = await setupContext()
    level.merge({ classesCount: 2 })
    await level.save()

    const first = await createClass('Morning squad')
    const second = await createClass('Evening squad')
    const scheduledFirst = await scheduleClass(first.id)
    const scheduledSecond = await scheduleClass(second.id)

    await new ClassSeriesAuthoringService().planLesson(scheduledFirst, {
      objectives: ['First shared lesson.'],
    })
    await new ClassSeriesAuthoringService().planLesson(scheduledSecond, {
      objectives: ['Second shared lesson.'],
    })

    await expectAuthoringError(
      assert,
      () =>
        new ClassSeriesAuthoringService().planLesson(scheduledFirst, {
          objectives: ['This should exceed the level allowance.'],
        }),
      'This level already has all 2 lessons it allows this term.'
    )
  })
})
