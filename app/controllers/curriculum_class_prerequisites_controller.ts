import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumPrerequisiteService from '#services/curriculum_prerequisite_service'
import { storeCurriculumClassPrerequisiteValidator } from '#validators/curriculum'

const CYCLE_MESSAGE = 'That would make these classes depend on each other.'

async function ownedClass(id: number, organisationId: number) {
  return CurriculumClass.query()
    .where('id', id)
    .where('organisationId', organisationId)
    .firstOrFail()
}

export default class CurriculumClassPrerequisitesController {
  @inject()
  async store(
    { auth, params, request, response, session }: HttpContext,
    prerequisites: CurriculumPrerequisiteService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumClassPrerequisiteValidator)
    const curriculumClass = await ownedClass(params.classId, organisationId)
    // The prerequisite must be a class of the same organisation.
    const prerequisite = await ownedClass(payload.prerequisiteClassId, organisationId)

    if (await prerequisites.wouldCreateCycle(curriculumClass.id, prerequisite.id)) {
      session.flash('error', CYCLE_MESSAGE)
      return response.redirect().back()
    }

    const already = await CurriculumClassPrerequisite.query()
      .where('curriculumClassId', curriculumClass.id)
      .where('prerequisiteClassId', prerequisite.id)
      .first()
    if (already) {
      session.flash('error', 'This class is already a pre-requisite.')
      return response.redirect().back()
    }

    await CurriculumClassPrerequisite.create({
      curriculumClassId: curriculumClass.id,
      prerequisiteClassId: prerequisite.id,
    })

    session.flash('success', 'Pre-requisite added.')
    return response.redirect().back()
  }

  /** `:id` is the prerequisite class id, so the page can remove what it shows. */
  async destroy({ auth, params, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await ownedClass(params.classId, organisationId)

    const link = await CurriculumClassPrerequisite.query()
      .where('curriculumClassId', curriculumClass.id)
      .where('prerequisiteClassId', params.id)
      .firstOrFail()
    await link.delete()

    session.flash('success', 'Pre-requisite removed.')
    return response.redirect().back()
  }
}
