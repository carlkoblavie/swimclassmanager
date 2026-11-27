import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass, { CLASS_NAME_TAKEN } from '#models/curriculum_class'
import CurriculumStageClass from '#models/curriculum_stage_class'
import { updateCurriculumClassValidator } from '#validators/curriculum'

/** Library classes are shared by every curriculum of the organisation. */
export default class CurriculumClassesController {
  async update({ auth, params, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumClassValidator)
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    if (
      payload.name !== undefined &&
      (await CurriculumClass.nameTaken(organisationId, payload.name, {
        exceptId: curriculumClass.id,
      }))
    ) {
      session.flash('error', CLASS_NAME_TAKEN)
      return response.redirect().back()
    }

    if (payload.name !== undefined) {
      curriculumClass.name = payload.name
    }
    if (payload.durationMinutes !== undefined) {
      curriculumClass.durationMinutes = payload.durationMinutes
    }
    if (payload.mainObjective !== undefined) {
      curriculumClass.mainObjective = payload.mainObjective || null
    }
    await curriculumClass.save()

    session.flash('success', 'Class saved.')
    return response.redirect().back()
  }

  async destroy({ auth, params, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    const placed = await CurriculumStageClass.query()
      .where('curriculumClassId', curriculumClass.id)
      .first()
    if (placed) {
      session.flash('error', 'This class is placed in a curriculum. Remove it from there first.')
      return response.redirect().back()
    }

    await curriculumClass.delete()

    session.flash('success', 'Class deleted.')
    return response.redirect().toRoute('curricula.index')
  }
}
