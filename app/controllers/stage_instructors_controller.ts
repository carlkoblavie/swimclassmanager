import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumStage from '#models/curriculum_stage'
import School from '#models/school'
import StageInstructorService from '#services/stage_instructor_service'
import { assignStageInstructorsValidator } from '#validators/swimming_class'

export default class StageInstructorsController {
  /**
   * Staff a curriculum stage for the active school: a lead and supporting instructors, applied
   * to every Level stage built from it.
   */
  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    service: StageInstructorService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const stage = await CurriculumStage.query()
      .where('id', params.stageId)
      .whereHas('curriculum', (query) => query.where('organisationId', user.activeOrganisationId!))
      .firstOrFail()
    const payload = await request.validateUsing(assignStageInstructorsValidator)
    await service.assignToCurriculumStage(school, stage, payload)

    session.flash('success', 'Stage instructors updated.')
    return response.redirect().back()
  }
}
