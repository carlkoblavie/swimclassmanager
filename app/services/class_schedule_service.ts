import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import ClassAuthoringException from '#exceptions/class_authoring_exception'
import type ClassLesson from '#models/class_lesson'
import CurriculumStageClass from '#models/curriculum_stage_class'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import type School from '#models/school'
import SwimmingClass from '#models/swimming_class'
import Term from '#models/term'
import ClassSeriesAuthoringService from '#services/class_series_authoring_service'
import { classCode, nextTierNumber } from '#values/account_code'
import type { ScheduleClassLessonsInput } from '#validators/swimming_class'

/** A Level with no lesson count has no practical cap on a class's lessons. */
const UNCAPPED_LESSONS = 9999

/** The insert hit the unique (school, term, Level, curriculum class) instance index. */
function isInstanceKeyConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ''
  return (
    message.includes('swimming_classes_instance_unique') ||
    message.includes('UNIQUE constraint failed: swimming_classes.school_id')
  )
}

/**
 * Schedules a curriculum class's lessons for a term in one Level. The class
 * record (`swimming_classes`) is the hidden instance per (school, term,
 * Level, curriculum class): found or created here, never by hand.
 */
@inject()
export default class ClassScheduleService {
  constructor(protected authoring: ClassSeriesAuthoringService) {}

  /**
   * Find or create the instance, then add the window's lesson dates. One
   * transaction: a refused date leaves no new instance behind.
   */
  async schedule(
    school: School,
    data: ScheduleClassLessonsInput
  ): Promise<{ swimmingClass: SwimmingClass; lessons: ClassLesson[] }> {
    return db.transaction(async (trx) => {
      const { level, levelStage, placement } = await this.resolve(
        school,
        data.levelId,
        data.curriculumClassId,
        trx
      )
      const term = await this.loadTerm(school, data.termId, trx)

      let swimmingClass = await this.instanceFor(
        school,
        term.id,
        level.id,
        data.curriculumClassId,
        trx
      )
      if (!swimmingClass) {
        const codeRows = await SwimmingClass.query({ client: trx }).select('code')
        const existingCodes = codeRows.map((row) => row.code)
        swimmingClass = new SwimmingClass()
        swimmingClass.merge({
          schoolId: school.id,
          termId: term.id,
          levelId: level.id,
          levelStageId: levelStage.id,
          curriculumClassId: data.curriculumClassId,
          name: placement.curriculumClass.name,
          durationMinutes: placement.curriculumClass.durationMinutes,
          code: classCode(levelStage.code, nextTierNumber(existingCodes, 'class')),
          location: null,
        })
      }

      swimmingClass.useTransaction(trx)
      // The per-class cap always mirrors the Level's lesson count.
      swimmingClass.maxLessons = level.classesCount ?? UNCAPPED_LESSONS
      // A blank location keeps the one already set.
      if (data.location) {
        swimmingClass.location = data.location
      }
      try {
        await swimmingClass.save()
      } catch (error) {
        // A concurrent request created the same instance first.
        if (isInstanceKeyConflict(error)) {
          throw new ClassAuthoringException('This class was just scheduled — try again.')
        }
        throw error
      }

      const lessons = await this.authoring.generateLessons(swimmingClass, data, trx)
      return { swimmingClass, lessons }
    })
  }

  /** The live (not cancelled) instance of a curriculum class in a Level and term. */
  async instanceFor(
    school: School,
    termId: number,
    levelId: number,
    curriculumClassId: number,
    trx?: TransactionClientContract
  ): Promise<SwimmingClass | null> {
    return SwimmingClass.query(trx ? { client: trx } : {})
      .where('schoolId', school.id)
      .where('termId', termId)
      .where('levelId', levelId)
      .where('curriculumClassId', curriculumClassId)
      .whereNull('cancelledAt')
      .first()
  }

  /** The Level stage whose curriculum stage holds the curriculum class. */
  async levelStageFor(
    school: School,
    levelId: number,
    curriculumClassId: number,
    trx?: TransactionClientContract
  ): Promise<LevelStage> {
    const { levelStage } = await this.resolve(school, levelId, curriculumClassId, trx)
    return levelStage
  }

  /**
   * The Level (in the school's organisation, available to the school), the
   * curriculum class's placement within the Level's covered curriculum
   * stages, and the Level stage at that placement's position.
   */
  protected async resolve(
    school: School,
    levelId: number,
    curriculumClassId: number,
    trx?: TransactionClientContract
  ): Promise<{ level: Level; levelStage: LevelStage; placement: CurriculumStageClass }> {
    const client = trx ? { client: trx } : {}
    const level = await Level.query(client)
      .where('id', levelId)
      .withScopes((scopes) => scopes.forOrganisation(school.organisationId))
      .preload('program')
      .preload('schoolLevelSettings', (settingsQuery) => settingsQuery.where('schoolId', school.id))
      .firstOrFail()

    if (!level.program.isActive) {
      throw new ClassAuthoringException('This program is not yet active.')
    }

    if (level.schoolLevelSettings[0]?.available === false) {
      throw new ClassAuthoringException('This program level is not available for this school.')
    }
    if (level.curriculumId === null) {
      throw new ClassAuthoringException('Link a curriculum to schedule classes')
    }

    const placements = await CurriculumStageClass.query(client)
      .where('curriculumId', level.curriculumId)
      .where('curriculumClassId', curriculumClassId)
      .preload('stage')
      .preload('curriculumClass')
    const placement = placements
      .filter(
        (candidate) => level.stageCount === null || candidate.stage.position <= level.stageCount
      )
      .sort((a, b) => a.stage.position - b.stage.position)[0]
    if (!placement) {
      throw new ClassAuthoringException("This class is not part of this level's curriculum stages.")
    }

    const levelStage = await LevelStage.query(client)
      .where('levelId', level.id)
      .where('position', placement.stage.position)
      .first()
    if (!levelStage) {
      throw new ClassAuthoringException("This class is not part of this level's curriculum stages.")
    }

    return { level, levelStage, placement }
  }

  protected async loadTerm(
    school: School,
    termId: number,
    trx: TransactionClientContract
  ): Promise<Term> {
    const term = await Term.query({ client: trx })
      .where('id', termId)
      .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', school.id))
      .first()
    if (!term) {
      throw new ClassAuthoringException('Choose a term from one of this school’s swim years.')
    }
    return term
  }
}
