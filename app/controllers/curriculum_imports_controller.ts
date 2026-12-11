import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import CurriculumImportService from '#services/curriculum_import_service'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import { storeCurriculumImportValidator } from '#validators/curriculum'

function importedMessage(name: string, skippedSkills: string[]) {
  if (skippedSkills.length === 0) {
    return `Imported as ${name}.`
  }
  const count = skippedSkills.length
  const skipped =
    count === 1
      ? "1 skill was skipped because it's hidden or archived"
      : `${count} skills were skipped because they're hidden or archived`
  return `Imported as ${name} — ${skipped} in your Skill Bank: ${skippedSkills.join(', ')}.`
}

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
      levels: await imports.levels(organisationId),
    })
  }

  @inject()
  async store({ auth, request, response, session }: HttpContext, imports: CurriculumImportService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumImportValidator)
    const { curriculum, skippedSkills } = await imports.importLevel(organisationId, payload.levelId)

    session.flash('success', importedMessage(curriculum.name, skippedSkills))
    return response.redirect().toRoute('curricula.show', { id: curriculum.id })
  }
}
