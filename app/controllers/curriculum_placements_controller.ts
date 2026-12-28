import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass, { CLASS_NAME_TAKEN } from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumClassViewService from '#services/curriculum_class_view_service'
import PositionService from '#services/position_service'
import SkillBankService from '#services/skill_bank_service'
import {
  storeCurriculumPlacementValidator,
  updateCurriculumPlacementValidator,
} from '#validators/curriculum'

async function ownedPlacement(id: number, organisationId: number) {
  return CurriculumStageClass.query()
    .where('id', id)
    .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
    .preload('curriculum')
    .preload('stage')
    .preload('curriculumClass')
    .firstOrFail()
}

async function ownedStage(id: number, organisationId: number) {
  return CurriculumStage.query()
    .where('id', id)
    .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
    .firstOrFail()
}

export default class CurriculumPlacementsController {
  /**
   * Places an existing library class (`classId`) or creates a new one and places it. A new class
   * may bring its objective, assessment goals, skills and pre-requisites, all saved in one step.
   */
  @inject()
  async store(
    { auth, params, request, response, session }: HttpContext,
    skillBank: SkillBankService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumPlacementValidator)
    const stage = await ownedStage(params.stageId, organisationId)

    const existing = payload.classId
      ? await CurriculumClass.query()
          .where('id', payload.classId)
          .where('organisationId', organisationId)
          .firstOrFail()
      : null

    if (!existing && (payload.name === undefined || payload.durationMinutes === undefined)) {
      session.flash('error', 'Pick a class from the library or give the new class a name.')
      return response.redirect().back()
    }
    if (!existing && payload.lessonsCount === undefined) {
      session.flash('error', 'Give the new class its number of lessons.')
      return response.redirect().back()
    }

    // Skills come from the organisation's Skill Bank; pre-requisites are its own classes.
    const skillIds = existing ? [] : (payload.skillBankSkillIds ?? [])
    const prerequisiteIds = existing ? [] : (payload.prerequisiteClassIds ?? [])
    if (skillIds.length > 0) {
      const bankSkills = await skillBank.forOrganisation(organisationId)
      const offered = new Set(bankSkills.map((skill) => skill.id))
      if (skillIds.some((id) => !offered.has(id))) {
        return response.abort({ message: 'Skill not found' }, 404)
      }
    }
    if (prerequisiteIds.length > 0) {
      const owned = await CurriculumClass.query()
        .where('organisationId', organisationId)
        .whereIn('id', prerequisiteIds)
      if (owned.length !== prerequisiteIds.length) {
        return response.abort({ message: 'Class not found' }, 404)
      }
    }

    const error = await db.transaction(async (trx) => {
      let curriculumClass = existing

      if (curriculumClass) {
        const already = await CurriculumStageClass.query({ client: trx })
          .where('curriculumId', stage.curriculumId)
          .where('curriculumClassId', curriculumClass.id)
          .first()
        if (already) {
          return 'This class is already in this curriculum.'
        }
      } else {
        if (await CurriculumClass.nameTaken(organisationId, payload.name!, { trx })) {
          return CLASS_NAME_TAKEN
        }
        curriculumClass = await CurriculumClass.create(
          {
            organisationId,
            name: payload.name!,
            durationMinutes: payload.durationMinutes!,
            lessonsCount: payload.lessonsCount!,
            mainObjective: payload.mainObjective || null,
          },
          { client: trx }
        )
        const classId = curriculumClass.id
        for (const [index, text] of (payload.goals ?? []).entries()) {
          await CurriculumClassGoal.create(
            { curriculumClassId: classId, text, position: index + 1 },
            { client: trx }
          )
        }
        for (const skillBankSkillId of skillIds) {
          await CurriculumClassSkill.create(
            { curriculumClassId: classId, skillBankSkillId },
            { client: trx }
          )
        }
        // A brand-new class has no dependents, so its pre-requisites cannot form a cycle.
        for (const prerequisiteClassId of prerequisiteIds) {
          await CurriculumClassPrerequisite.create(
            { curriculumClassId: classId, prerequisiteClassId },
            { client: trx }
          )
        }
      }

      const last = await CurriculumStageClass.query({ client: trx })
        .where('curriculumStageId', stage.id)
        .max('position as top')
        .first()
      await CurriculumStageClass.create(
        {
          curriculumId: stage.curriculumId,
          curriculumStageId: stage.id,
          curriculumClassId: curriculumClass.id,
          position: Number(last?.$extras.top ?? 0) + 1,
        },
        { client: trx }
      )
      return null
    })

    if (error) {
      session.flash('error', error)
    } else {
      session.flash('success', 'Class added.')
    }
    return response.redirect().back()
  }

  @inject()
  async show(
    { auth, params, inertia }: HttpContext,
    outline: CurriculumOutlineService,
    classView: CurriculumClassViewService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const placement = await ownedPlacement(params.id, organisationId)
    const ladder = (await outline.outline(placement.curriculumId)).stages.flatMap(
      (stage) => stage.placements
    )
    const index = ladder.findIndex((entry) => entry.id === placement.id)
    const neighbour = (entry?: { id: number; code: string; name: string }) =>
      entry ? { placementId: entry.id, code: entry.code, name: entry.name } : null

    return inertia.render('curriculum/class', {
      ...(await classView.propsFor(placement.curriculumClass, organisationId, {
        stage: placement.stage,
        ladder,
      })),
      curriculum: { id: placement.curriculum.id, name: placement.curriculum.name },
      stage: { id: placement.stage.id, num: placement.stage.position, name: placement.stage.name },
      placement: { id: placement.id, code: outline.codeFor(placement) },
      previous: neighbour(ladder[index - 1]),
      next: neighbour(ladder[index + 1]),
    })
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    positions: PositionService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumPlacementValidator)
    const placement = await ownedPlacement(params.id, organisationId)

    await db.transaction(async (trx) => {
      await positions.move(
        placement,
        CurriculumStageClass.query().where('curriculumStageId', placement.curriculumStageId),
        payload.move === 'up' ? 'earlier' : 'later',
        trx
      )
    })

    session.flash('success', 'Class moved.')
    return response.redirect().back()
  }

  @inject()
  async destroy(
    { auth, params, response, session }: HttpContext,
    positions: PositionService,
    outline: CurriculumOutlineService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const placement = await ownedPlacement(params.id, organisationId)

    const refusal = await outline.scheduledUseRefusal(
      placement.curriculumId,
      placement.curriculumClassId,
      'removed from this stage'
    )
    if (refusal) {
      session.flash('error', refusal)
      return response
        .redirect()
        .toRoute('curriculum_stages.show', { id: placement.curriculumStageId })
    }

    await db.transaction(async (trx) => {
      await trx.from(CurriculumStageClass.table).where('id', placement.id).delete()
      await positions.compact(
        CurriculumStageClass.query().where('curriculumStageId', placement.curriculumStageId),
        trx
      )
    })

    session.flash('success', 'Class removed from the stage.')
    return response
      .redirect()
      .toRoute('curriculum_stages.show', { id: placement.curriculumStageId })
  }
}
