import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumImportService from '#services/curriculum_import_service'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import { storeCurriculumImportValidator } from '#validators/curriculum'

/** Importing a Program Level as a new draft curriculum. */
export default class CurriculumImportsController {
  @inject()
  async create(
    { auth, inertia }: HttpContext,
    outline: CurriculumOutlineService,
    imports: CurriculumImportService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!

    return inertia.render('curriculum/import', {
      tree: await outline.treeFor(organisationId),
      levels: await imports.levels(),
    })
  }

  @inject()
  async store({ auth, request, response, session }: HttpContext, imports: CurriculumImportService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumImportValidator)
    const curriculum = await imports.importLevel(organisationId, payload.levelId)

    session.flash('success', `Imported as ${curriculum.name}.`)
    return response.redirect().toRoute('curricula.show', { id: curriculum.id })
  }
}
