import type { HttpContext } from '@adonisjs/core/http'
import Level from '#models/level'
import { programSelectionValidator } from '#validators/program'

export default class LevelsController {
  /** The old Level page: opens the Level in the Programs tree. */
  async show({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const level = await Level.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .firstOrFail()
    const { termId } = await request.validateUsing(programSelectionValidator)

    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { levelId: level.id, ...(termId ? { termId } : {}) } })
  }
}
