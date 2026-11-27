import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import PositionService from '#services/position_service'
import SkillBankService from '#services/skill_bank_service'
import { storeCurriculumStageSkillValidator } from '#validators/curriculum'

async function ownedStage(id: number, organisationId: number) {
  return CurriculumStage.query()
    .where('id', id)
    .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
    .firstOrFail()
}

/** A stage's "skills to cover", from the organisation's Skill Bank. */
export default class CurriculumStageSkillsController {
  @inject()
  async store(
    { auth, params, request, response, session }: HttpContext,
    skillBank: SkillBankService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumStageSkillValidator)
    const stage = await ownedStage(params.stageId, organisationId)

    const bank = await skillBank.forOrganisation(organisationId)
    const allowed = bank.some((skill) => skill.id === payload.skillBankSkillId)
    if (!allowed) {
      return response.abort({ message: 'Skill not found' }, 404)
    }

    const error = await db.transaction(async (trx) => {
      const already = await CurriculumStageSkill.query({ client: trx })
        .where('curriculumStageId', stage.id)
        .where('skillBankSkillId', payload.skillBankSkillId)
        .first()
      if (already) {
        return 'This skill is already one of the stage’s skills.'
      }

      const last = await CurriculumStageSkill.query({ client: trx })
        .where('curriculumStageId', stage.id)
        .max('position as top')
        .first()
      await CurriculumStageSkill.create(
        {
          curriculumStageId: stage.id,
          skillBankSkillId: payload.skillBankSkillId,
          position: Number(last?.$extras.top ?? 0) + 1,
        },
        { client: trx }
      )
      return null
    })

    if (error) {
      session.flash('error', error)
    } else {
      session.flash('success', 'Skill added to the stage.')
    }
    return response.redirect().back()
  }

  /** `:id` is the Skill Bank skill id, the same as a class's skills. */
  @inject()
  async destroy({ auth, params, response, session }: HttpContext, positions: PositionService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const stage = await ownedStage(params.stageId, organisationId)
    const link = await CurriculumStageSkill.query()
      .where('curriculumStageId', stage.id)
      .where('skillBankSkillId', params.id)
      .firstOrFail()

    await db.transaction(async (trx) => {
      await trx.from(CurriculumStageSkill.table).where('id', link.id).delete()
      await positions.compact(
        CurriculumStageSkill.query().where('curriculumStageId', stage.id),
        trx
      )
    })

    session.flash('success', 'Skill removed from the stage.')
    return response.redirect().back()
  }
}
