import type { HttpContext } from '@adonisjs/core/http'
import Level from '#models/level'
import SchoolLevelSetting from '#models/school_level_setting'
import { updateLevelSettingsValidator } from '#validators/level_setting'

export default class LevelSettingsController {
  async update({ params, auth, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const level = await Level.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .firstOrFail()
    const { available, termId } = await request.validateUsing(updateLevelSettingsValidator)

    // Prices live on Plans now; this only says whether the school runs the Level.
    await SchoolLevelSetting.updateOrCreate({ schoolId, levelId: level.id }, { available })

    session.flash('success', 'Level settings updated.')
    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { levelId: level.id, ...(termId ? { termId } : {}) } })
  }
}
