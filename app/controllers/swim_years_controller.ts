import { inject } from '@adonisjs/core'
import LessonPhaseService, { lessonPhaseOption } from '#services/lesson_phase_service'
import type { HttpContext } from '@adonisjs/core/http'
import School from '#models/school'
import SwimYear from '#models/swim_year'
import SchoolAgeGroupService from '#services/school_age_group_service'
import SwimYearAuthoringService from '#services/swim_year_authoring_service'
import SwimYearTransformer from '#transformers/swim_year_transformer'
import { storeSwimYearValidator, updateSwimYearValidator } from '#validators/swim_year'

export default class SwimYearsController {
  /**
   * The settings page listing the school's swim years and terms
   */
  @inject()
  async index({ auth, inertia }: HttpContext, ageGroups: SchoolAgeGroupService) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    const swimYears = await SwimYear.query()
      .where('schoolId', schoolId)
      .preload('terms', (termsQuery) => termsQuery.withCount('swimmingClasses').orderBy('position'))
      .orderBy('startsOn', 'desc')

    const lessonPhases = await new LessonPhaseService().forOrganisation(
      user.activeOrganisationId!,
      { includeInactive: true }
    )

    const school = await School.findOrFail(schoolId)

    return inertia.render('settings/swim_years', {
      // Shown only to those who can see Finance, who save it through finance.payment_instructions.
      paymentInstructions: school.paymentInstructions ?? '',
      lessonPhases: lessonPhases.map(lessonPhaseOption),
      swimYears: SwimYearTransformer.transform(swimYears),
      ageGroups: (await ageGroups.allForOrganisation(user.activeOrganisationId!)).map((group) => ({
        id: group.id,
        displayName: group.displayName,
        minAgeYear: group.minAgeYear,
        maxAgeYear: group.maxAgeYear,
        position: group.position,
        isActive: group.isActive,
      })),
    })
  }

  /**
   * Create a swim year with its terms
   */
  @inject()
  async store(
    { auth, request, response, session }: HttpContext,
    authoring: SwimYearAuthoringService
  ) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const payload = await request.validateUsing(storeSwimYearValidator)

    const swimYear = await authoring.create(school, payload)

    session.flash('success', `Swim year ${swimYear.name} created.`)
    return response.redirect().toRoute('swim_years.index')
  }

  /**
   * Update a swim year and sync its terms
   */
  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    authoring: SwimYearAuthoringService
  ) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const swimYear = await SwimYear.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()

    const payload = await request.validateUsing(updateSwimYearValidator)
    await authoring.update(swimYear, payload)

    session.flash('success', `Swim year ${swimYear.name} updated.`)
    return response.redirect().toRoute('swim_years.index')
  }

  /**
   * Delete a swim year (refused while classes are tied to its terms)
   */
  @inject()
  async destroy(
    { auth, params, response, session }: HttpContext,
    authoring: SwimYearAuthoringService
  ) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const swimYear = await SwimYear.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()

    await authoring.destroy(swimYear)

    session.flash('success', `Swim year ${swimYear.name} removed.`)
    return response.redirect().toRoute('swim_years.index')
  }
}
