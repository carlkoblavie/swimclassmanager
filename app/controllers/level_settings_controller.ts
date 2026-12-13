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
    const { fee, available, termId } = await request.validateUsing(updateLevelSettingsValidator)

    await SchoolLevelSetting.updateOrCreate(
      { schoolId, levelId: level.id },
      { fee: fee === null ? null : Math.round(fee * 100), available }
    )

    session.flash('success', 'Level settings updated.')
    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { levelId: level.id, ...(termId ? { termId } : {}) } })
  }
}
