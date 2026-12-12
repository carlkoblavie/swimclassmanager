import type { HttpContext } from '@adonisjs/core/http'
import SchoolActivityCategory from '#models/school_activity_category'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import {
  storeSchoolActivityCategoryValidator,
  updateSchoolActivityCategoryValidator,
} from '#validators/bank'

export default class ActivityBankCategoriesController {
  async store({ auth, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeSchoolActivityCategoryValidator)

    const duplicate = await SchoolActivityCategory.query()
      .where('organisationId', organisationId)
      .whereRaw('lower(trim(name)) = ?', [payload.name.trim().toLowerCase()])
      .first()
    if (duplicate) {
      session.flash(
        'error',
        duplicate.isActive
          ? `A category called "${duplicate.name}" is already in the bank.`
          : `A disabled category called "${duplicate.name}" still uses this name. Choose a different name.`
      )
      return response.redirect().back()
    }

    const total = await SchoolActivityCategory.query()
      .where('organisationId', organisationId)
      .count('* as total')

    await SchoolActivityCategory.create({
      organisationId,
      name: payload.name,
      purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
      position: Number(total[0].$extras.total) + 1,
      isActive: true,
    })

    session.flash('success', 'Activity category added.')
    return response.redirect().toRoute('activity_bank.index')
  }

  async update({ auth, request, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateSchoolActivityCategoryValidator)
    const category = await SchoolActivityCategory.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    const duplicate = await SchoolActivityCategory.query()
      .where('organisationId', organisationId)
      .whereRaw('lower(trim(name)) = ?', [payload.name.trim().toLowerCase()])
      .whereNot('id', category.id)
      .first()
    if (duplicate) {
      session.flash(
        'error',
        duplicate.isActive
          ? `A category called "${duplicate.name}" is already in the bank.`
          : `A disabled category called "${duplicate.name}" still uses this name. Choose a different name.`
      )
      return response.redirect().back()
    }

    category.name = payload.name
    await category.save()

    session.flash('success', 'Activity category renamed.')
    return response.redirect().toRoute('activity_bank.index')
  }

  async destroy({ auth, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const category = await SchoolActivityCategory.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    category.isActive = false
    await category.save()

    session.flash('success', 'Activity category disabled.')
    return response.redirect().toRoute('activity_bank.index')
  }
}
