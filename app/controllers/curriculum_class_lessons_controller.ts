import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassLesson from '#models/curriculum_class_lesson'
import PositionService from '#services/position_service'
import {
  storeCurriculumClassLessonValidator,
  updateCurriculumClassLessonValidator,
} from '#validators/curriculum'

async function ownedLesson(id: number, organisationId: number) {
  return CurriculumClassLesson.query()
    .where('id', id)
    .whereHas('curriculumClass', (query) => query.where('organisationId', organisationId))
    .firstOrFail()
}

export default class CurriculumClassLessonsController {
  async store({ auth, params, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumClassLessonValidator)
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.classId)
      .where('organisationId', organisationId)
      .firstOrFail()

    await db.transaction(async (trx) => {
      const last = await CurriculumClassLesson.query({ client: trx })
        .where('curriculumClassId', curriculumClass.id)
        .max('position as top')
        .first()
      await CurriculumClassLesson.create(
        {
          curriculumClassId: curriculumClass.id,
          title: payload.title,
          position: Number(last?.$extras.top ?? 0) + 1,
        },
        { client: trx }
      )
    })

    session.flash('success', 'Lesson added.')
    return response.redirect().back()
  }

  /** Renames the lesson and/or moves it among the class's lessons. */
  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    positions: PositionService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumClassLessonValidator)
    const lesson = await ownedLesson(params.id, organisationId)

    if (payload.title === undefined && !payload.move) {
      return response.redirect().back()
    }

    // The lesson instance is bound to the transaction, so it is not saved again afterwards.
    await db.transaction(async (trx) => {
      lesson.useTransaction(trx)
      if (payload.title !== undefined) {
        lesson.title = payload.title
        await lesson.save()
      }
      if (payload.move) {
        await positions.move(
          lesson,
          CurriculumClassLesson.query().where('curriculumClassId', lesson.curriculumClassId),
          payload.move,
          trx
        )
      }
    })

    session.flash('success', 'Lesson saved.')
    return response.redirect().back()
  }

  @inject()
  async destroy({ auth, params, response, session }: HttpContext, positions: PositionService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const lesson = await ownedLesson(params.id, organisationId)

    await db.transaction(async (trx) => {
      await trx.from(CurriculumClassLesson.table).where('id', lesson.id).delete()
      await positions.compact(
        CurriculumClassLesson.query().where('curriculumClassId', lesson.curriculumClassId),
        trx
      )
    })

    session.flash('success', 'Lesson deleted.')
    return response.redirect().back()
  }
}
