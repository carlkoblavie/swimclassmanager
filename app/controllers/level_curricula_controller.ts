import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Curriculum from '#models/curriculum'
import Level from '#models/level'
import LevelCurriculumException from '#exceptions/level_curriculum_exception'
import LevelCurriculumService from '#services/level_curriculum_service'
import { updateLevelCurriculumValidator } from '#validators/level'

export default class LevelCurriculaController {
  @inject()
  async update(
    { params, auth, request, response, session }: HttpContext,
    levelCurriculum: LevelCurriculumService
  ) {
    const user = auth.getUserOrFail()
    const level = await Level.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .firstOrFail()
    const {
      curriculumId,
      stageCount = null,
      termId,
    } = await request.validateUsing(updateLevelCurriculumValidator)

    try {
      await levelCurriculum.link(level, curriculumId, curriculumId === null ? null : stageCount)
    } catch (error) {
      if (!(error instanceof LevelCurriculumException)) throw error
      // Inertia needs a 303 on a non-GET redirect; the framework upgrades it for us.
      session.flashAll()
      session.flash('error', error.message)
      return response.redirect().back()
    }

    if (curriculumId === null) {
      session.flash('success', 'Level unlinked from its curriculum.')
    } else {
      const curriculum = await Curriculum.findOrFail(curriculumId)
      const range = stageCount === 1 ? 'stage 1' : `stages 1–${stageCount}`
      session.flash('success', `Level linked to ${curriculum.name}, ${range}.`)
    }
    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { levelId: level.id, ...(termId ? { termId } : {}) } })
  }
}
