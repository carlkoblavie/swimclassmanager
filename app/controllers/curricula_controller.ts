import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Curriculum from '#models/curriculum'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import LevelCurriculumService from '#services/level_curriculum_service'
import CurriculumPrerequisiteService from '#services/curriculum_prerequisite_service'
import PositionService from '#services/position_service'
import { storeCurriculumValidator, updateCurriculumValidator } from '#validators/curriculum'

const DUPLICATE_MESSAGE = 'A curriculum with this name already exists.'

async function nameTaken(organisationId: number, name: string, exceptId?: number) {
  const query = Curriculum.query()
    .where('organisationId', organisationId)
    .whereRaw('lower(name) = ?', [name.toLowerCase()])
  if (exceptId) {
    query.whereNot('id', exceptId)
  }
  return (await query.first()) !== null
}

export default class CurriculaController {
  @inject()
  async index({ auth, inertia, response }: HttpContext, outline: CurriculumOutlineService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const tree = await outline.treeFor(organisationId)

    if (tree.length > 0) {
      return response.redirect().toRoute('curricula.show', { id: tree[0].id })
    }

    return inertia.render('curriculum/index', { tree })
  }

  async store({ auth, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumValidator)

    if (await nameTaken(organisationId, payload.name)) {
      session.flash('error', DUPLICATE_MESSAGE)
      return response.redirect().back()
    }

    const curriculum = await Curriculum.create({ organisationId, name: payload.name })

    session.flash('success', 'Curriculum created.')
    return response.redirect().toRoute('curricula.show', { id: curriculum.id })
  }

  @inject()
  async show(
    { auth, params, inertia }: HttpContext,
    outline: CurriculumOutlineService,
    prerequisites: CurriculumPrerequisiteService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculum = await Curriculum.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()
    const tree = await outline.treeFor(organisationId)
    const node = tree.find((entry) => entry.id === curriculum.id)
    const totals = await outline.totalsFor(curriculum.id)

    return inertia.render('curriculum/show', {
      tree,
      curriculum: {
        id: curriculum.id,
        /** 1-based place in the side tree, shown as "CURRICULUM N". */
        ordinal: tree.findIndex((entry) => entry.id === curriculum.id) + 1,
        name: curriculum.name,
        description: curriculum.description,
        status: curriculum.status,
      },
      warnings: await prerequisites.warningsFor(curriculum.id),
      stats: {
        stages: node?.stageCount ?? 0,
        classes: node?.classCount ?? 0,
        skills: totals.skills,
        goals: totals.goals,
      },
    })
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    prerequisites: CurriculumPrerequisiteService,
    positions: PositionService,
    levelCurricula: LevelCurriculumService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumValidator)
    const curriculum = await Curriculum.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    if (payload.move) {
      await db.transaction(async (trx) => {
        await positions.move(
          curriculum,
          Curriculum.query().where('organisationId', organisationId),
          payload.move!,
          trx
        )
      })
      session.flash('success', 'Curriculum moved.')
      return response.redirect().back()
    }

    if (payload.name === undefined) {
      return response.redirect().back()
    }

    if (await nameTaken(organisationId, payload.name, curriculum.id)) {
      session.flash('error', DUPLICATE_MESSAGE)
      return response.redirect().back()
    }

    if (payload.status !== undefined && payload.status !== 'published') {
      const refusal =
        curriculum.status === 'published' ? await levelCurricula.refusalForUsed(curriculum) : null
      if (refusal) {
        session.flash('error', refusal)
        return response.redirect().back()
      }
    }

    if (payload.status === 'published' && curriculum.status !== 'published') {
      const warnings = await prerequisites.warningsFor(curriculum.id)
      if (warnings.length > 0) {
        session.flash('error', 'Resolve the warnings before publishing this curriculum.')
        return response.redirect().back()
      }
    }

    curriculum.name = payload.name
    if (payload.description !== undefined) {
      curriculum.description = payload.description || null
    }
    if (payload.status !== undefined) {
      curriculum.status = payload.status
    }
    await curriculum.save()

    session.flash('success', 'Curriculum saved.')
    return response.redirect().back()
  }

  @inject()
  async destroy(
    { auth, params, response, session }: HttpContext,
    positions: PositionService,
    levelCurricula: LevelCurriculumService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculum = await Curriculum.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    const refusal = await levelCurricula.refusalForUsed(curriculum)
    if (refusal) {
      session.flash('error', refusal)
      return response.redirect().back()
    }

    await db.transaction(async (trx) => {
      curriculum.useTransaction(trx)
      await curriculum.delete()
      await positions.compact(Curriculum.query().where('organisationId', organisationId), trx)
    })

    session.flash('success', 'Curriculum deleted.')
    return response.redirect().toRoute('curricula.index')
  }
}
