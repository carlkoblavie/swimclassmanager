import type { HttpContext } from '@adonisjs/core/http'
import CurriculumClass, { CLASS_NAME_TAKEN } from '#models/curriculum_class'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import { inject } from '@adonisjs/core'
import { byName } from '#services/natural_sort'
import CurriculumClassViewService from '#services/curriculum_class_view_service'
import {
  storeCurriculumClassValidator,
  updateCurriculumClassValidator,
} from '#validators/curriculum'

/** Library classes are shared by every curriculum of the organisation. */
export default class CurriculumClassesController {
  @inject()
  async index({ auth, inertia }: HttpContext, outline: CurriculumOutlineService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const library = await CurriculumClass.query()
      .where('organisationId', organisationId)
      .withCount('skills')
      .withCount('goals')
    library.sort((a, b) => byName(a.name, b.name))
    const usage = await outline.usageByClass(organisationId)

    return inertia.render('curriculum/library', {
      tree: await outline.treeFor(organisationId),
      classes: library.map((entry) => ({
        id: entry.id,
        name: entry.name,
        durationMinutes: entry.durationMinutes,
        skillCount: Number(entry.$extras.skills_count ?? 0),
        goalCount: Number(entry.$extras.goals_count ?? 0),
        usedIn: usage.get(entry.id) ?? [],
      })),
    })
  }

  @inject()
  async show({ auth, params, inertia }: HttpContext, classView: CurriculumClassViewService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    return inertia.render('curriculum/class', {
      ...(await classView.propsFor(curriculumClass, organisationId, null)),
      curriculum: null,
      stage: null,
      placement: null,
      previous: null,
      next: null,
    })
  }

  /** Creates a library class that isn't placed anywhere yet. */
  async store({ auth, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumClassValidator)

    if (await CurriculumClass.nameTaken(organisationId, payload.name)) {
      session.flash('error', CLASS_NAME_TAKEN)
      return response.redirect().back()
    }

    await CurriculumClass.create({
      organisationId,
      name: payload.name,
      durationMinutes: payload.durationMinutes,
    })
    session.flash('success', 'Class created.')
    return response.redirect().back()
  }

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

  @inject()
  async destroy(
    { auth, params, response, session }: HttpContext,
    outline: CurriculumOutlineService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    const block = await outline.deletionBlock(curriculumClass.id)
    if (block) {
      session.flash('error', block)
      return response.redirect().back()
    }

    await curriculumClass.delete()

    session.flash('success', 'Class deleted.')
    return response.redirect().toRoute('curriculum_classes.index')
  }
}
