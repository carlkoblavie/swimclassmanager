import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import SchoolSkillBankFamily from '#models/school_skill_bank_family'
import SkillBankFamilyService from '#services/skill_bank_family_service'
import { storeSkillBankFamilyValidator, updateSkillBankFamilyValidator } from '#validators/bank'

export default class SkillBankFamiliesController {
  @inject()
  async store({ auth, request, response, session }: HttpContext, families: SkillBankFamilyService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeSkillBankFamilyValidator)
    await families.ensureDefaults(organisationId)

    const duplicate = await SchoolSkillBankFamily.query()
      .where('organisationId', organisationId)
      .whereRaw('lower(display_name) = ?', [payload.displayName.toLowerCase()])
      .where('isActive', true)
      .first()
    if (duplicate) {
      session.flash('error', 'A skill family with this name already exists.')
      return response.redirect().back()
    }

    await SchoolSkillBankFamily.create({
      organisationId,
      familyKey: await families.uniqueFamilyKey(organisationId, payload.displayName),
      displayName: payload.displayName,
      position: await families.nextPosition(organisationId),
      isActive: true,
    })

    session.flash('success', 'Skill family added.')
    return response.redirect().toRoute('skill_bank.index')
  }

  async update({ auth, request, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateSkillBankFamilyValidator)
    const family = await SchoolSkillBankFamily.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    const duplicate = await SchoolSkillBankFamily.query()
      .where('organisationId', organisationId)
      .whereRaw('lower(display_name) = ?', [payload.displayName.toLowerCase()])
      .whereNot('id', family.id)
      .where('isActive', true)
      .first()
    if (duplicate) {
      session.flash('error', 'A skill family with this name already exists.')
      return response.redirect().back()
    }

    family.displayName = payload.displayName
    await family.save()

    session.flash('success', 'Skill family renamed.')
    return response.redirect().toRoute('skill_bank.index')
  }

  async destroy({ auth, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const family = await SchoolSkillBankFamily.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .where('isActive', true)
      .firstOrFail()

    family.isActive = false
    await family.save()

    session.flash('success', 'Skill family deleted.')
    return response.redirect().toRoute('skill_bank.index')
  }
}
