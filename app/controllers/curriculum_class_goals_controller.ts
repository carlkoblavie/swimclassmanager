import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import PositionService from '#services/position_service'
import { curriculumClassGoalValidator } from '#validators/curriculum'

async function ownedGoal(id: number, organisationId: number) {
  return CurriculumClassGoal.query()
    .where('id', id)
    .whereHas('curriculumClass', (query) => query.where('organisationId', organisationId))
    .firstOrFail()
}

export default class CurriculumClassGoalsController {
  async store({ auth, params, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(curriculumClassGoalValidator)
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.classId)
      .where('organisationId', organisationId)
      .firstOrFail()

    await db.transaction(async (trx) => {
      const last = await CurriculumClassGoal.query({ client: trx })
        .where('curriculumClassId', curriculumClass.id)
        .max('position as top')
        .first()
      await CurriculumClassGoal.create(
        {
          curriculumClassId: curriculumClass.id,
          text: payload.text,
          position: Number(last?.$extras.top ?? 0) + 1,
        },
        { client: trx }
      )
    })

    session.flash('success', 'Goal added.')
    return response.redirect().back()
  }

  async update({ auth, params, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(curriculumClassGoalValidator)
    const goal = await ownedGoal(params.id, organisationId)

    goal.text = payload.text
    await goal.save()

    session.flash('success', 'Goal saved.')
    return response.redirect().back()
  }

  @inject()
  async destroy({ auth, params, response, session }: HttpContext, positions: PositionService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const goal = await ownedGoal(params.id, organisationId)

    await db.transaction(async (trx) => {
      await trx.from(CurriculumClassGoal.table).where('id', goal.id).delete()
      await positions.compact(
        CurriculumClassGoal.query().where('curriculumClassId', goal.curriculumClassId),
        trx
      )
    })

    session.flash('success', 'Goal deleted.')
    return response.redirect().back()
  }
}
