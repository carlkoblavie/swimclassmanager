import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClassLesson from '#models/curriculum_class_lesson'
import CurriculumClassLessonActivity from '#models/curriculum_class_lesson_activity'
import PositionService from '#services/position_service'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import {
  storeCurriculumLessonActivityValidator,
  updateCurriculumLessonActivityValidator,
} from '#validators/curriculum'

async function ownedLesson(id: number, organisationId: number) {
  return CurriculumClassLesson.query()
    .where('id', id)
    .whereHas('curriculumClass', (query) => query.where('organisationId', organisationId))
    .firstOrFail()
}

async function ownedLessonActivity(id: number, organisationId: number) {
  return CurriculumClassLessonActivity.query()
    .where('id', id)
    .whereHas('lesson', (lessons) =>
      lessons.whereHas('curriculumClass', (query) => query.where('organisationId', organisationId))
    )
    .firstOrFail()
}

export default class CurriculumLessonActivitiesController {
  /** Adds an active activity from the organisation's own Activity Bank. */
  @inject()
  async store(
    { auth, params, request, response, session }: HttpContext,
    activityBank: SchoolActivityBankService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumLessonActivityValidator)
    const lesson = await ownedLesson(params.lessonId, organisationId)

    const allowed = (await activityBank.forOrganisation(organisationId)).some((category) =>
      category.activities.some((activity) => activity.id === payload.schoolActivityId)
    )
    if (!allowed) {
      return response.abort({ message: 'Activity not found' }, 404)
    }

    await db.transaction(async (trx) => {
      const last = await CurriculumClassLessonActivity.query({ client: trx })
        .where('curriculumClassLessonId', lesson.id)
        .max('position as top')
        .first()
      await CurriculumClassLessonActivity.create(
        {
          curriculumClassLessonId: lesson.id,
          schoolActivityId: payload.schoolActivityId,
          position: Number(last?.$extras.top ?? 0) + 1,
        },
        { client: trx }
      )
    })

    session.flash('success', 'Activity added.')
    return response.redirect().back()
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    positions: PositionService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumLessonActivityValidator)
    const row = await ownedLessonActivity(params.id, organisationId)

    await db.transaction(async (trx) => {
      await positions.move(
        row,
        CurriculumClassLessonActivity.query().where(
          'curriculumClassLessonId',
          row.curriculumClassLessonId
        ),
        payload.move,
        trx
      )
    })

    session.flash('success', 'Activity moved.')
    return response.redirect().back()
  }

  @inject()
  async destroy({ auth, params, response, session }: HttpContext, positions: PositionService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const row = await ownedLessonActivity(params.id, organisationId)

    await db.transaction(async (trx) => {
      await trx.from(CurriculumClassLessonActivity.table).where('id', row.id).delete()
      await positions.compact(
        CurriculumClassLessonActivity.query().where(
          'curriculumClassLessonId',
          row.curriculumClassLessonId
        ),
        trx
      )
    })

    session.flash('success', 'Activity removed.')
    return response.redirect().back()
  }
}
