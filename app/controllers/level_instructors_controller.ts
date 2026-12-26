import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Level from '#models/level'
import School from '#models/school'
import StageInstructorService from '#services/stage_instructor_service'
import { assignLevelInstructorsValidator } from '#validators/swimming_class'

export default class LevelInstructorsController {
  /**
   * Staff a Level for the active school: a lead and supporting instructors who take its
   * learners through every stage, applied to all its stages, classes and lessons.
   */
  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    service: StageInstructorService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const level = await Level.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .firstOrFail()
    const { termId, ...payload } = await request.validateUsing(assignLevelInstructorsValidator)
    await service.assignToLevel(school, level, payload)

    session.flash('success', 'Level instructors updated.')
    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { levelId: level.id, ...(termId ? { termId } : {}) } })
  }
}
