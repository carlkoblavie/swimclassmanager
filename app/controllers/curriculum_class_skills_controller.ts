import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import SkillBankService from '#services/skill_bank_service'
import { storeCurriculumClassSkillValidator } from '#validators/curriculum'

async function ownedClass(id: number, organisationId: number) {
  return CurriculumClass.query()
    .where('id', id)
    .where('organisationId', organisationId)
    .firstOrFail()
}

export default class CurriculumClassSkillsController {
  /** Adds a skill from the organisation's Skill Bank (its own or a visible global one). */
  @inject()
  async store(
    { auth, params, request, response, session }: HttpContext,
    skillBank: SkillBankService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumClassSkillValidator)
    const curriculumClass = await ownedClass(params.classId, organisationId)

    const allowed = (await skillBank.forOrganisation(organisationId)).some(
      (skill) => skill.id === payload.skillBankSkillId
    )
    if (!allowed) {
      return response.abort({ message: 'Skill not found' }, 404)
    }

    const already = await CurriculumClassSkill.query()
      .where('curriculumClassId', curriculumClass.id)
      .where('skillBankSkillId', payload.skillBankSkillId)
      .first()
    if (already) {
      session.flash('error', 'This skill is already covered by the class.')
      return response.redirect().back()
    }

    await CurriculumClassSkill.create({
      curriculumClassId: curriculumClass.id,
      skillBankSkillId: payload.skillBankSkillId,
    })

    session.flash('success', 'Skill added.')
    return response.redirect().back()
  }

  /** `:id` is the Skill Bank skill id, so the page can remove a skill by what it shows. */
  async destroy({ auth, params, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await ownedClass(params.classId, organisationId)

    const link = await CurriculumClassSkill.query()
      .where('curriculumClassId', curriculumClass.id)
      .where('skillBankSkillId', params.id)
      .firstOrFail()
    await link.delete()

    session.flash('success', 'Skill removed.')
    return response.redirect().back()
  }
}
