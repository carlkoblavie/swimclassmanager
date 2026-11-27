import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass, { CLASS_NAME_TAKEN } from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import SkillBankService from '#services/skill_bank_service'
import PositionService from '#services/position_service'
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
  /** Places an existing library class (`classId`) or creates a new one and places it. */
  async store({ auth, params, request, response, session }: HttpContext) {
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
          },
          { client: trx }
        )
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
    skillBank: SkillBankService,
    activityBank: SchoolActivityBankService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const placement = await ownedPlacement(params.id, organisationId)
    const curriculumClass = placement.curriculumClass
    await curriculumClass.load('goals')
    await curriculumClass.load('skills', (query) => query.orderBy('name'))
    await curriculumClass.load('prerequisites', (query) => query.orderBy('name'))
    await curriculumClass.load('lessons', (lessons) =>
      lessons.preload('activities', (activities) => activities.preload('schoolActivity'))
    )
    const categories = await activityBank.forOrganisation(organisationId)
    const bank = await skillBank.forOrganisation(organisationId)
    const coveredIds = new Set(curriculumClass.skills.map((skill) => skill.id))
    await placement.stage.load('skills', (query) =>
      query.orderBy('curriculum_stage_skills.position')
    )
    const stageSkillIds = new Set(placement.stage.skills.map((skill) => skill.id))
    const offered = new Set(bank.map((skill) => skill.id))
    const tree = await outline.treeFor(organisationId)
    const ladder = (await outline.outline(placement.curriculumId)).stages.flatMap(
      (stage) => stage.placements
    )
    const placementOf = new Map(ladder.map((entry) => [entry.classId, entry]))
    const prerequisiteIds = new Set(curriculumClass.prerequisites.map((entry) => entry.id))
    const candidates = await CurriculumClass.query()
      .where('organisationId', organisationId)
      .whereNot('id', curriculumClass.id)
      .orderBy('name')
    const index = ladder.findIndex((entry) => entry.id === placement.id)
    const neighbour = (entry?: { id: number; code: string; name: string }) =>
      entry ? { placementId: entry.id, code: entry.code, name: entry.name } : null

    return inertia.render('curriculum/class', {
      tree,
      curriculum: { id: placement.curriculum.id, name: placement.curriculum.name },
      stage: { id: placement.stage.id, num: placement.stage.position, name: placement.stage.name },
      placement: { id: placement.id, code: outline.codeFor(placement) },
      curriculumClass: {
        id: curriculumClass.id,
        name: curriculumClass.name,
        durationMinutes: curriculumClass.durationMinutes,
        mainObjective: curriculumClass.mainObjective,
        lessonMinutes: curriculumClass.lessons.length * curriculumClass.durationMinutes,
      },
      lessons: curriculumClass.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        activities: lesson.activities.map((entry) => ({
          id: entry.id,
          name: entry.schoolActivity.name,
          durationMinutes: entry.schoolActivity.durationMinutes,
        })),
      })),
      activityOptions: categories.flatMap((category) =>
        category.activities.map((activity) => ({
          id: activity.id,
          name: activity.name,
          category: category.name,
        }))
      ),
      goals: curriculumClass.goals.map((goal) => ({ id: goal.id, text: goal.text })),
      skills: curriculumClass.skills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        family: skill.family,
      })),
      // "+ Add skill" lists the stage's skills first ("From this stage"), then the rest of the bank.
      stageSkills: placement.stage.skills
        .filter((skill) => offered.has(skill.id) && !coveredIds.has(skill.id))
        .map((skill) => ({ id: skill.id, name: skill.name, family: skill.family })),
      bank: bank
        .filter((skill) => !coveredIds.has(skill.id) && !stageSkillIds.has(skill.id))
        .map((skill) => ({ id: skill.id, name: skill.name, family: skill.family })),
      prerequisites: curriculumClass.prerequisites.map((entry) => ({
        id: entry.id,
        name: entry.name,
        placementId: placementOf.get(entry.id)?.id ?? null,
        code: placementOf.get(entry.id)?.code ?? null,
      })),
      prerequisiteOptions: candidates
        .filter((entry) => !prerequisiteIds.has(entry.id))
        .map((entry) => ({ id: entry.id, name: entry.name })),
      previous: neighbour(ladder[index - 1]),
      next: neighbour(ladder[index + 1]),
      usedIn: await outline.usedIn(curriculumClass.id, organisationId),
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
  async destroy({ auth, params, response, session }: HttpContext, positions: PositionService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const placement = await ownedPlacement(params.id, organisationId)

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
