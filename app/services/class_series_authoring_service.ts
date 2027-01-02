import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import ClassAuthoringException from '#exceptions/class_authoring_exception'
import Level from '#models/level'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import School from '#models/school'
import SwimmingClass from '#models/swimming_class'
import ClassLesson from '#models/class_lesson'
import LessonActivity from '#models/lesson_activity'
import type LessonPhase from '#models/lesson_phase'
import Term from '#models/term'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'
import LessonPhaseService from '#services/lesson_phase_service'
import { assertDateWithinTerm } from '#services/lesson_slot_service'
import { cycleOn } from '#services/school_cycles'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import {
  type StoreClassLessonInput,
  type UpdateLessonActivitiesInput,
} from '#validators/swimming_class'

function uniqueNumbers(values: number[]): number[] {
  return [...new Set(values)]
}

function serializeEquipment(values: string[] | undefined): string | null {
  const equipment = [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))]
  return equipment.length > 0 ? JSON.stringify(equipment) : null
}

type LessonPlanSelection = {
  date?: DateTime
  startTime?: string
  location?: string | null
  coachMembershipId?: number | null
  objectives?: string[]
  skillIds?: number[]
}

type SchoolLessonActivitySelection = {
  activity: SchoolActivity
  durationMinutes: number
  ledBy: number
  phase: LessonPhase | null
}

type CustomSchoolActivitySelection = Omit<SchoolLessonActivitySelection, 'phase'> & {
  phaseId: number | null
}

export default class ClassSeriesAuthoringService {
  protected lessonCapacity = new ClassLessonCapacityService()

  /**
   * Plan the class's next lesson: dates are system-appended on the class's
   * weekday after the last planned lesson; the payload carries only that
   * week's activities, drawn from the class's skills.
   */
  async planLesson(
    swimmingClass: SwimmingClass,
    data: StoreClassLessonInput
  ): Promise<ClassLesson> {
    return db.transaction(async (trx) => {
      const schoolActivities = await this.resolveLessonActivities(swimmingClass, data, trx)
      this.assertConclusionObservation(data)

      const weekday = swimmingClass.weekday
      if (weekday === null) {
        throw new ClassAuthoringException('Set this class’s schedule before planning lessons.')
      }
      const latest = await ClassLesson.query({ client: trx })
        .where('swimmingClassId', swimmingClass.id)
        .orderBy('date', 'desc')
        .first()
      const date = this.nextLessonDate(weekday, latest?.date ?? null)
      // The lesson runs in the cycle its date falls in; the lesson caps count per cycle.
      const term = await cycleOn(swimmingClass.schoolId, date, trx)
      if (!term) {
        throw new ClassAuthoringException(
          `No cycle covers ${date.toFormat('d LLL yyyy')}. Add it to a swim year first.`
        )
      }

      const classLessonCount = await ClassLesson.query({ client: trx })
        .where('swimmingClassId', swimmingClass.id)
        .where('termId', term.id)
        .where('isMakeup', false)
        .count('* as total')
        .first()
      const count = Number(classLessonCount?.$extras.total ?? 0)
      if (count >= swimmingClass.maxLessons) {
        throw new ClassAuthoringException(
          `This class already has all ${swimmingClass.maxLessons} ${swimmingClass.maxLessons === 1 ? 'lesson' : 'lessons'} it allows.`
        )
      }

      // The level's lesson cap is shared by every class in the level within a term.
      const level = await Level.findOrFail(swimmingClass.levelId, { client: trx })
      if (level.classesCount !== null) {
        const levelLessonCount = await this.lessonCapacity.countForLevel(
          swimmingClass.schoolId,
          swimmingClass.levelId,
          term.id,
          trx
        )
        if (levelLessonCount >= level.classesCount) {
          throw new ClassAuthoringException(
            `This level already has all ${level.classesCount} ${level.classesCount === 1 ? 'lesson' : 'lessons'} it allows this term.`
          )
        }
      }

      swimmingClass.useTransaction(trx)
      const lesson = await swimmingClass.related('lessons').create({
        date,
        termId: term.id,
        startTime: swimmingClass.startTime,
        location: swimmingClass.location,
        objectives: data.objectives?.join('\n') || null,
        equipment: serializeEquipment(data.equipment),
        notes: data.notes ?? null,
        observation: data.observation ?? null,
        concludedAt: data.intent === 'conclude' ? DateTime.now() : null,
      })
      await this.syncLessonActivities(lesson, schoolActivities)
      return lesson
    })
  }

  /** The next occurrence of the class weekday strictly after the anchor. */
  protected nextLessonDate(weekday: number, latest: DateTime | null): DateTime {
    const today = DateTime.now().startOf('day')
    let anchor = latest && latest > today ? latest : today
    let candidate = anchor.plus({ days: 1 })
    while (candidate.weekday !== weekday) {
      candidate = candidate.plus({ days: 1 })
    }
    return candidate
  }

  /**
   * Update a planned lesson's activities and notes; its system-assigned
   * date is immutable.
   */
  async updateLesson(lesson: ClassLesson, data: StoreClassLessonInput): Promise<ClassLesson> {
    return db.transaction(async (trx) => {
      const swimmingClass = await SwimmingClass.findOrFail(lesson.swimmingClassId, { client: trx })
      const schoolActivities = await this.resolveLessonActivities(swimmingClass, data, trx)
      this.assertConclusionObservation(data)

      lesson.useTransaction(trx)
      // Saving activities keeps the objectives when the form sends none.
      if (data.objectives?.length) {
        lesson.objectives = data.objectives.join('\n')
      }
      lesson.equipment = serializeEquipment(data.equipment)
      lesson.notes = data.notes ?? null
      lesson.observation = data.observation ?? null
      lesson.concludedAt =
        data.intent === 'conclude' ? (lesson.concludedAt ?? DateTime.now()) : null
      await lesson.save()

      await LessonActivity.query({ client: trx }).where('classLessonId', lesson.id).delete()
      await this.syncLessonActivities(lesson, schoolActivities)
      return lesson
    })
  }

  async updateLessonActivities(
    lesson: ClassLesson,
    data: UpdateLessonActivitiesInput
  ): Promise<ClassLesson> {
    return db.transaction(async (trx) => {
      const swimmingClass = await SwimmingClass.findOrFail(lesson.swimmingClassId, { client: trx })
      const schoolActivities = await this.resolveLessonActivities(swimmingClass, data, trx)

      lesson.useTransaction(trx)
      await LessonActivity.query({ client: trx }).where('classLessonId', lesson.id).delete()
      await this.syncLessonActivities(lesson, schoolActivities)
      return lesson
    })
  }

  /** Update one lesson's plan: date/time, place, coach, objectives, and skills. */
  async updateLessonPlan(lesson: ClassLesson, data: LessonPlanSelection): Promise<void> {
    await db.transaction(async (trx) => {
      const swimmingClass = await SwimmingClass.findOrFail(lesson.swimmingClassId, { client: trx })

      if (data.coachMembershipId) {
        const coach = await trx
          .from('memberships')
          .where('id', data.coachMembershipId)
          .where('school_id', swimmingClass.schoolId)
          .first()
        if (!coach) {
          throw new ClassAuthoringException('Choose a coach from this school.')
        }
      }

      if (data.date) {
        // A lesson moves within its own cycle; plan usage counts it there.
        if (lesson.termId) {
          const term = await Term.findOrFail(lesson.termId, { client: trx })
          assertDateWithinTerm(data.date, term)
        }

        const dateAlreadyUsed = await ClassLesson.query({ client: trx })
          .where('swimmingClassId', swimmingClass.id)
          .whereNot('id', lesson.id)
          .where('date', data.date.toISODate()!)
          .first()
        if (dateAlreadyUsed) {
          throw new ClassAuthoringException('This class already has a lesson on that date.')
        }
      }

      lesson.useTransaction(trx)
      if (data.date) {
        lesson.date = data.date
      }
      if (data.objectives !== undefined) {
        lesson.objectives = data.objectives.join('\n')
      }
      if (data.skillIds !== undefined) {
        lesson.skills = JSON.stringify(data.skillIds)
      }
      if (data.startTime !== undefined) {
        lesson.startTime = data.startTime
      }
      if (data.location !== undefined) {
        lesson.location = data.location
      }
      if (data.coachMembershipId !== undefined) {
        lesson.coachMembershipId = data.coachMembershipId
      }
      await lesson.save()
    })
  }

  /** Copy a lesson's activity snapshots into empty lessons in the same stage. */
  async copyLessonActivities(
    sourceLesson: ClassLesson,
    targetLessonIds: number[]
  ): Promise<number> {
    return db.transaction(async (trx) => {
      const source = await ClassLesson.query({ client: trx })
        .where('id', sourceLesson.id)
        .preload('lessonActivities', (activitiesQuery) => activitiesQuery.orderBy('position'))
        .firstOrFail()
      const sourceClass = await SwimmingClass.findOrFail(source.swimmingClassId, { client: trx })

      if (source.lessonActivities.length === 0) {
        throw new ClassAuthoringException('The source lesson has no activities to copy.')
      }

      const uniqueTargetIds = uniqueNumbers(targetLessonIds)
      const targets = await ClassLesson.query({ client: trx })
        .whereIn('id', uniqueTargetIds)
        .whereHas('swimmingClass', (classQuery) =>
          classQuery
            .where('schoolId', sourceClass.schoolId)
            .where('levelStageId', sourceClass.levelStageId)
        )
        .preload('lessonActivities')

      if (targets.length !== uniqueTargetIds.length) {
        throw new ClassAuthoringException('Choose lessons from the same stage.')
      }

      if (targets.some((target) => target.lessonActivities.length > 0)) {
        throw new ClassAuthoringException('Activities can only be copied into empty lessons.')
      }

      const activitySnapshots = source.lessonActivities.map((activity) => ({
        levelStageActivityId: activity.levelStageActivityId,
        schoolActivityId: activity.schoolActivityId,
        categoryName: activity.categoryName,
        activityName: activity.activityName,
        activityDescription: activity.activityDescription,
        durationMinutes: activity.durationMinutes,
        ledBy: activity.ledBy,
        lessonPhaseId: activity.lessonPhaseId,
        phase: activity.phase,
        successCue: activity.successCue,
        position: activity.position,
      }))

      for (const target of targets) {
        target.useTransaction(trx)
        await target.related('lessonActivities').createMany(activitySnapshots)
      }

      return targets.length
    })
  }

  protected assertConclusionObservation(data: StoreClassLessonInput): void {
    if (data.intent === 'conclude' && !data.observation?.trim()) {
      throw new ClassAuthoringException(
        'Lesson observation is required before concluding a lesson.'
      )
    }
  }

  /** The lesson's bank activities, then its new custom ones, in the order they were sent. */
  protected async resolveLessonActivities(
    swimmingClass: SwimmingClass,
    data: StoreClassLessonInput | UpdateLessonActivitiesInput,
    trx: TransactionClientContract
  ): Promise<SchoolLessonActivitySelection[]> {
    const customActivities = await this.resolveCustomSchoolActivities(swimmingClass, data, trx)
    const phaseIds = [
      ...(data.schoolActivityIds ?? []).map(
        (_, index) => data.schoolActivityPhaseIds?.[index] ?? null
      ),
      ...customActivities.map((selection) => selection.phaseId),
    ]
    // Any of the organisation's phases, including one turned off since the lesson was planned.
    const organisationPhases = await new LessonPhaseService().forOrganisation(
      await this.classOrganisationId(swimmingClass, trx),
      { includeInactive: true, client: trx }
    )
    const phaseById = new Map(organisationPhases.map((phase) => [phase.id, phase]))
    const phases = phaseIds.map((id) => {
      if (id === null) {
        return null
      }
      const phase = phaseById.get(id)
      if (!phase) {
        throw new ClassAuthoringException('Choose a lesson phase from this organisation.')
      }
      return phase
    })
    return this.resolveSchoolActivities(
      swimmingClass,
      [
        ...(data.schoolActivityIds ?? []),
        ...customActivities.map((selection) => selection.activity.id),
      ],
      [
        ...(data.schoolActivityDurations ?? []),
        ...customActivities.map((selection) => selection.durationMinutes),
      ],
      [
        ...(data.schoolActivityLedBys ?? []),
        ...customActivities.map((selection) => selection.ledBy),
      ],
      phases,
      trx
    )
  }

  protected async resolveSchoolActivities(
    swimmingClass: SwimmingClass,
    requested: number[],
    requestedDurations: number[],
    requestedLedBys: number[],
    requestedPhases: (LessonPhase | null)[],
    trx: TransactionClientContract
  ): Promise<SchoolLessonActivitySelection[]> {
    if (requested.length === 0) {
      return []
    }
    const activityIds = uniqueNumbers(requested)

    const organisationId = await this.classOrganisationId(swimmingClass, trx)
    const activities = await SchoolActivity.query({ client: trx })
      .where('organisationId', organisationId)
      .where('isActive', true)
      .whereIn('id', activityIds)
      .preload('category')

    if (activities.length !== activityIds.length) {
      throw new ClassAuthoringException('Choose activities from this organisation’s activity bank.')
    }

    // The class's Activity Bank scope (see `SchoolActivityBankService.scopeFromSkills`): an
    // activity untagged by skill, or tagged with one of the curriculum class's skills.
    const classSkillRows: { skill_bank_skill_id: number }[] = await trx
      .from('curriculum_class_skills')
      .where('curriculum_class_id', swimmingClass.curriculumClassId)
      .select('skill_bank_skill_id')
    const classSkillIds = new Set(classSkillRows.map((row) => row.skill_bank_skill_id))
    const tags = await trx
      .from('school_activity_skill_bank_skills')
      .whereIn('school_activity_id', activityIds)
      .select('school_activity_id', 'skill_bank_skill_id')
    const tagsByActivity = new Map<number, number[]>()
    for (const tag of tags as { school_activity_id: number; skill_bank_skill_id: number }[]) {
      tagsByActivity.set(tag.school_activity_id, [
        ...(tagsByActivity.get(tag.school_activity_id) ?? []),
        tag.skill_bank_skill_id,
      ])
    }

    for (const activity of activities) {
      const skillTags = tagsByActivity.get(activity.id) ?? []
      if (skillTags.length > 0 && !skillTags.some((skillId) => classSkillIds.has(skillId))) {
        throw new ClassAuthoringException(
          'A selected activity bank item does not match this class curriculum.'
        )
      }
    }

    const byId = new Map(activities.map((activity) => [activity.id, activity]))
    return requested.flatMap((id, index) => {
      const activity = byId.get(id)
      return activity
        ? [
            {
              activity,
              durationMinutes: requestedDurations[index] ?? activity.durationMinutes,
              ledBy: requestedLedBys[index] ?? activity.ledBy,
              phase: requestedPhases[index] ?? null,
            },
          ]
        : []
    })
  }

  /**
   * The organisation that owns the class's school, and with it the banks the
   * class draws from.
   */
  protected async classOrganisationId(
    swimmingClass: SwimmingClass,
    trx: TransactionClientContract
  ): Promise<number> {
    const school = await School.findOrFail(swimmingClass.schoolId, { client: trx })
    return school.organisationId
  }

  protected async resolveCustomSchoolActivities(
    swimmingClass: SwimmingClass,
    data: StoreClassLessonInput | UpdateLessonActivitiesInput,
    trx: TransactionClientContract
  ): Promise<CustomSchoolActivitySelection[]> {
    const names = data.customActivityNames ?? []
    if (names.length === 0) {
      return []
    }

    const categoryIds = data.customActivityCategoryIds ?? []
    const descriptions = data.customActivityDescriptions ?? []
    const successCues = data.customActivitySuccessCues ?? []
    const durations = data.customActivityDurations ?? []
    const ledBys = data.customActivityLedBys ?? []
    const phaseIds = data.customActivityPhaseIds ?? []
    const organisationId = await this.classOrganisationId(swimmingClass, trx)
    const categories = await SchoolActivityCategory.query({ client: trx })
      .where('organisationId', organisationId)
      .where('isActive', true)
      .whereIn('id', uniqueNumbers(categoryIds))
    const categoryById = new Map(categories.map((category) => [category.id, category]))
    const maxPositionRow = await SchoolActivity.query({ client: trx })
      .where('organisationId', organisationId)
      .max('position as maxPosition')
      .first()
    let nextPosition = Number(maxPositionRow?.$extras.maxPosition ?? 0) + 1
    const selections: CustomSchoolActivitySelection[] = []

    for (const [index, rawName] of names.entries()) {
      const name = rawName.trim()
      if (!name) {
        continue
      }

      const categoryId = categoryIds[index]
      const category = categoryById.get(categoryId)
      if (!category) {
        throw new ClassAuthoringException(
          'Choose a category from this organisation’s activity bank.'
        )
      }

      const duration = durations[index] ?? 1
      const ledBy = ledBys[index] ?? LessonActivityLeader.INSTRUCTOR
      let activity = await SchoolActivity.query({ client: trx })
        .where('organisationId', organisationId)
        .where('name', name)
        .first()

      if (activity) {
        if (!activity.isActive) {
          activity.useTransaction(trx)
          activity.isActive = true
          await activity.save()
        }
      } else {
        activity = await SchoolActivity.create(
          {
            organisationId,
            schoolActivityCategoryId: category.id,
            name,
            description: descriptions[index] || null,
            successCue: successCues[index] || null,
            durationMinutes: duration,
            ledBy,
            focusArea: null,
            equipment: null,
            safetyNotes: null,
            progressionEasier: null,
            progressionHarder: null,
            levelId: null,
            levelStageId: null,
            levelStageSkillId: null,
            levelStageActivityId: null,
            position: nextPosition++,
            isActive: true,
            sourceType: 'school',
            sourceKey: null,
            sourceVersion: null,
          },
          { client: trx }
        )
      }

      selections.push({
        activity,
        durationMinutes: duration,
        ledBy,
        phaseId: phaseIds[index] ?? null,
      })
    }

    return selections
  }

  // Lessons write Activity Bank rows only; legacy `level_stage_activity_id` rows are read, never
  // written.
  protected async syncLessonActivities(
    lesson: ClassLesson,
    schoolActivities: SchoolLessonActivitySelection[]
  ): Promise<void> {
    await lesson.related('lessonActivities').createMany(
      schoolActivities.map((selection, index) => {
        const activity = selection.activity
        const category = activity.category
        return {
          levelStageActivityId: null,
          schoolActivityId: activity.id,
          position: index + 1,
          categoryName: category?.name ?? 'Activity Bank',
          activityName: activity.name,
          activityDescription: activity.description,
          durationMinutes: selection.durationMinutes,
          ledBy: selection.ledBy,
          lessonPhaseId: selection.phase?.id ?? null,
          phase: selection.phase?.name ?? null,
          successCue: activity.successCue,
        }
      })
    )
  }

  async removeLesson(lesson: ClassLesson): Promise<void> {
    await db.transaction(async (trx) => {
      await LessonActivity.query({ client: trx }).where('classLessonId', lesson.id).delete()
      lesson.useTransaction(trx)
      await lesson.delete()
    })
  }
}
