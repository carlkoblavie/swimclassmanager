import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import PositionService from '#services/position_service'
import {
  storeCurriculumStageValidator,
  updateCurriculumStageValidator,
} from '#validators/curriculum'

async function ownedStage(id: number, organisationId: number) {
  return CurriculumStage.query()
    .where('id', id)
    .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
    .preload('curriculum')
    .firstOrFail()
}

export default class CurriculumStagesController {
  async store({ auth, params, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumStageValidator)
    const curriculum = await Curriculum.query()
      .where('id', params.curriculumId)
      .where('organisationId', organisationId)
      .firstOrFail()

    await db.transaction(async (trx) => {
      const last = await CurriculumStage.query({ client: trx })
        .where('curriculumId', curriculum.id)
        .max('position as top')
        .first()
      const position = Number(last?.$extras.top ?? 0) + 1
      await CurriculumStage.create(
        { curriculumId: curriculum.id, name: payload.name, position },
        { client: trx }
      )
    })

    session.flash('success', 'Stage added.')
    return response.redirect().back()
  }

  @inject()
  async show({ auth, params, inertia }: HttpContext, outline: CurriculumOutlineService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const stage = await ownedStage(params.id, organisationId)
    const total = await CurriculumStage.query()
      .where('curriculumId', stage.curriculumId)
      .count('* as total')
      .first()
      .then((row) => Number(row?.$extras.total ?? 0))
    const tree = await outline.treeFor(organisationId)

    return inertia.render('curriculum/stage', {
      tree,
      curriculum: { id: stage.curriculum.id, name: stage.curriculum.name },
      stage: { id: stage.id, name: stage.name, num: stage.position, total },
    })
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    positions: PositionService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumStageValidator)
    const stage = await ownedStage(params.id, organisationId)

    if (payload.name === undefined && !payload.move) {
      return response.redirect().back()
    }

    // Rename and move commit together or not at all. The stage instance is bound
    // to the transaction, so it must not be saved again after the callback.
    await db.transaction(async (trx) => {
      stage.useTransaction(trx)
      if (payload.name !== undefined) {
        stage.name = payload.name
        await stage.save()
      }
      if (payload.move) {
        await positions.move(
          stage,
          CurriculumStage.query().where('curriculumId', stage.curriculumId),
          payload.move,
          trx
        )
      }
    })

    session.flash('success', 'Stage saved.')
    return response.redirect().back()
  }

  @inject()
  async destroy({ auth, params, response, session }: HttpContext, positions: PositionService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const stage = await ownedStage(params.id, organisationId)

    await db.transaction(async (trx) => {
      stage.useTransaction(trx)
      await stage.delete()
      await positions.compact(
        CurriculumStage.query().where('curriculumId', stage.curriculumId),
        trx
      )
    })

    session.flash('success', 'Stage deleted.')
    return response.redirect().toRoute('curricula.show', { id: stage.curriculumId })
  }
}
