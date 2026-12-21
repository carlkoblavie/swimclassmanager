import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Plan from '#models/plan'
import Program from '#models/program'
import PlanAuthoringService from '#services/plan_authoring_service'
import { planLevelOptions } from '#services/plan_level_options'
import PlanTransformer from '#transformers/plan_transformer'
import ProgramTransformer from '#transformers/program_transformer'
import { newPlanQueryValidator, planValidator } from '#validators/plan'

/**
 * The Plans menu: everything sold on the website. Plans belong to the
 * organisation; their price override and availability are per school (the
 * user's active school).
 */
export default class PlansController {
  async index({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    const programs = await Program.query()
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .preload('levels', (levelsQuery) =>
        levelsQuery
          .preload('schoolLevelSettings', (settingsQuery) =>
            settingsQuery.where('schoolId', schoolId)
          )
          .preload('plans', (plansQuery) =>
            plansQuery
              .preload('schoolPlanSettings', (settingsQuery) =>
                settingsQuery.where('schoolId', schoolId)
              )
              .orderBy('position')
              .orderBy('id')
          )
          .orderBy('id')
      )
      .orderBy('name')

    return inertia.render('plans/index', {
      programs: ProgramTransformer.transform(programs, schoolId).useVariant('forPlans'),
    })
  }

  async create({ auth, inertia, request }: HttpContext) {
    const user = auth.getUserOrFail()
    // "Add plan" from a level under "Not on the website" preselects it.
    const { levelId } = await request.validateUsing(newPlanQueryValidator)

    return inertia.render('plans/create', {
      levelOptions: await planLevelOptions(user.activeOrganisationId!),
      levelId: levelId ?? null,
    })
  }

  @inject()
  async store({ auth, request, response, session }: HttpContext, authoring: PlanAuthoringService) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(planValidator, {
      meta: { organisationId: user.activeOrganisationId! },
    })
    const plan = await authoring.create(payload, user.activeOrganisationId!, user.activeSchoolId!)

    session.flash('success', `Plan ${plan.name} added.`)
    return response.redirect().toRoute('plans.index')
  }

  @inject()
  async edit({ auth, inertia, params }: HttpContext, authoring: PlanAuthoringService) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const plan = await Plan.query()
      .where('id', params.id)
      .where('organisationId', user.activeOrganisationId!)
      .preload('schoolPlanSettings', (settingsQuery) => settingsQuery.where('schoolId', schoolId))
      .firstOrFail()

    return inertia.render('plans/edit', {
      plan: PlanTransformer.transform(plan, schoolId).useVariant('forEdit'),
      levelOptions: await planLevelOptions(user.activeOrganisationId!),
      // Once bought, a plan's cohort level is fixed.
      levelLocked: await authoring.isSold(plan),
    })
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    authoring: PlanAuthoringService
  ) {
    const user = auth.getUserOrFail()
    const plan = await Plan.query()
      .where('id', params.id)
      .where('organisationId', user.activeOrganisationId!)
      .firstOrFail()
    const payload = await request.validateUsing(planValidator, {
      meta: { organisationId: user.activeOrganisationId! },
    })
    await authoring.update(plan, payload, user.activeSchoolId!)

    session.flash('success', `Plan ${plan.name} updated.`)
    return response.redirect().toRoute('plans.index')
  }

  @inject()
  async destroy({ auth, params, response, session }: HttpContext, authoring: PlanAuthoringService) {
    const user = auth.getUserOrFail()
    const plan = await Plan.query()
      .where('id', params.id)
      .where('organisationId', user.activeOrganisationId!)
      .firstOrFail()

    const outcome = await authoring.destroy(plan)

    session.flash(
      'success',
      outcome === 'deleted'
        ? `Plan ${plan.name} deleted.`
        : `Plan ${plan.name} has been bought, so it was deactivated instead.`
    )
    return response.redirect().toRoute('plans.index')
  }
}
