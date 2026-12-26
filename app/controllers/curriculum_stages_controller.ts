import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumPrerequisiteService from '#services/curriculum_prerequisite_service'
import LevelCurriculumService from '#services/level_curriculum_service'
import { byName } from '#services/natural_sort'
import PositionService from '#services/position_service'
import SkillBankService from '#services/skill_bank_service'
import StageInstructorService from '#services/stage_instructor_service'
import Membership from '#models/membership'
import { permissions } from '#start/permissions'
import InvitationTransformer from '#transformers/invitation_transformer'
import MembershipTransformer from '#transformers/membership_transformer'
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
  async show(
    { auth, params, inertia }: HttpContext,
    outline: CurriculumOutlineService,
    prerequisites: CurriculumPrerequisiteService,
    skillBank: SkillBankService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const stage = await ownedStage(params.id, organisationId)
    await stage.load('skills', (query) => query.orderBy('curriculum_stage_skills.position'))
    const total = await CurriculumStage.query()
      .where('curriculumId', stage.curriculumId)
      .count('* as total')
      .first()
      .then((row) => Number(row?.$extras.total ?? 0))
    const tree = await outline.treeFor(organisationId)
    const placements = await CurriculumStageClass.query()
      .where('curriculumStageId', stage.id)
      .orderBy('position')
      .preload('stage')
      .preload('curriculumClass', (query) => query.withCount('goals').preload('skills'))
    // Library classes not yet in this curriculum, offered by "Pick from library".
    const placedIds = await CurriculumStageClass.query()
      .where('curriculumId', stage.curriculumId)
      .select('curriculumClassId')
    const library = await CurriculumClass.query()
      .where('organisationId', organisationId)
      .whereNotIn(
        'id',
        placedIds.map((row) => row.curriculumClassId)
      )
    library.sort((a, b) => byName(a.name, b.name))
    // A stage skill is covered once any class placed in this stage has it.
    const coveredIds = new Set(
      placements.flatMap((placement) => placement.curriculumClass.skills.map((skill) => skill.id))
    )
    const stageSkillIds = new Set(stage.skills.map((skill) => skill.id))
    const bank = await skillBank.forOrganisation(organisationId)

    const allClasses = await CurriculumClass.query().where('organisationId', organisationId)
    allClasses.sort((a, b) => byName(a.name, b.name))

    // The active school's staffing of the stage, for those who staff stages.
    const user = auth.getUserOrFail()
    const membership = await Membership.query()
      .where('schoolId', user.activeSchoolId!)
      .where('userId', user.id)
      .preload('roles')
      .first()
    const access = membership ? await permissions.createAccessFor(membership) : undefined
    const canStaff = access?.allows('program.manage') ?? false
    const staffingService = new StageInstructorService()
    const staffing = canStaff
      ? await staffingService.forCurriculumStage(user.activeSchoolId!, stage)
      : null
    const options = canStaff
      ? await staffingService.optionsForSchool(user.activeSchoolId!)
      : { memberships: [], invitations: [] }

    return inertia.render('curriculum/stage', {
      tree,
      staffing,
      instructorOptions: MembershipTransformer.transform(options.memberships),
      pendingInstructorOptions: InvitationTransformer.transform(options.invitations),
      warnings: await prerequisites.warningsFor(stage.curriculumId),
      placements: placements.map((placement) => ({
        id: placement.id,
        code: outline.codeFor(placement),
        name: placement.curriculumClass.name,
        mainObjective: placement.curriculumClass.mainObjective,
        durationMinutes: placement.curriculumClass.durationMinutes,
        goalCount: Number(placement.curriculumClass.$extras.goals_count ?? 0),
        skillCount: placement.curriculumClass.skills.length,
      })),
      stageSkills: stage.skills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        family: skill.family,
        covered: coveredIds.has(skill.id),
      })),
      bank: bank
        .filter((skill) => !stageSkillIds.has(skill.id))
        .map((skill) => ({ id: skill.id, name: skill.name, family: skill.family })),
      library: library.map((entry) => ({
        id: entry.id,
        name: entry.name,
        durationMinutes: entry.durationMinutes,
      })),
      // Every class of the organisation, offered as a new class's entry (pre-requisite).
      classOptions: allClasses.map((entry) => ({ id: entry.id, name: entry.name })),
      curriculum: { id: stage.curriculum.id, name: stage.curriculum.name },
      stage: { id: stage.id, name: stage.name, num: stage.position, total },
      nextCode: await outline.nextCodeFor(stage),
    })
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    positions: PositionService,
    levelCurricula: LevelCurriculumService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumStageValidator)
    const stage = await ownedStage(params.id, organisationId)

    if (payload.name === undefined && !payload.move) {
      return response.redirect().back()
    }

    if (payload.move) {
      const total = await CurriculumStage.query()
        .where('curriculumId', stage.curriculumId)
        .count('* as total')
        .first()
        .then((row) => Number(row?.$extras.total ?? 0))
      const target = stage.position + (payload.move === 'earlier' ? -1 : 1)
      // At either end the move does nothing, so there is nothing to refuse.
      const refusal =
        target >= 1 && target <= total
          ? await levelCurricula.refusalForMove(stage.curriculumId, stage.position, target)
          : null
      if (refusal) {
        session.flash('error', refusal)
        return response.redirect().back()
      }
    }

    // Rename and move commit together or not at all. The stage instance is bound
    // to the transaction, so it must not be saved again after the callback.
    await db.transaction(async (trx) => {
      stage.useTransaction(trx)
      if (payload.name !== undefined) {
        const renamed = stage.name !== payload.name
        stage.name = payload.name
        await stage.save()
        if (renamed) {
          await levelCurricula.syncStageName(stage.id, trx)
        }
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
  async destroy(
    { auth, params, response, session }: HttpContext,
    positions: PositionService,
    levelCurricula: LevelCurriculumService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const stage = await ownedStage(params.id, organisationId)

    const refusal = await levelCurricula.refusalForDelete(stage.curriculumId, stage.position)
    if (refusal) {
      session.flash('error', refusal)
      return response.redirect().back()
    }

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
