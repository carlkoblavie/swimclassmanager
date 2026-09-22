import type { HttpContext } from '@adonisjs/core/http'
import SchoolActivityCategory from '#models/school_activity_category'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import {
  storeSchoolActivityCategoryValidator,
  updateSchoolActivityCategoryValidator,
} from '#validators/bank'

export default class ActivityBankCategoriesController {
  async store({ auth, request, response, session }: HttpContext) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const payload = await request.validateUsing(storeSchoolActivityCategoryValidator)

    const total = await SchoolActivityCategory.query()
      .where('schoolId', schoolId)
      .count('* as total')

    await SchoolActivityCategory.create({
      schoolId,
      name: payload.name,
      purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
      position: Number(total[0].$extras.total) + 1,
      isActive: true,
    })

    session.flash('success', 'Activity category added.')
    return response.redirect().toRoute('activity_bank.index')
  }

  async update({ auth, request, response, params, session }: HttpContext) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const payload = await request.validateUsing(updateSchoolActivityCategoryValidator)
    const category = await SchoolActivityCategory.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()

    category.name = payload.name
    await category.save()

    session.flash('success', 'Activity category renamed.')
    return response.redirect().toRoute('activity_bank.index')
  }

  async destroy({ auth, response, params, session }: HttpContext) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const category = await SchoolActivityCategory.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()

    category.isActive = false
    await category.save()

    session.flash('success', 'Activity category disabled.')
    return response.redirect().toRoute('activity_bank.index')
  }
}
