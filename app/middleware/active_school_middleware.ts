import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import Membership from '#models/membership'
import School from '#models/school'

export default class ActiveSchoolMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const user = ctx.auth.getUserOrFail()

    // A member who was disabled at their active school moves to another school they can use.
    const disabledHere = user.activeSchoolId
      ? await Membership.query()
          .where('userId', user.id)
          .where('schoolId', user.activeSchoolId)
          .whereNotNull('disabledAt')
          .first()
      : null

    if (user.activeSchoolId && !disabledHere) {
      const activeSchool = await School.find(user.activeSchoolId)

      if (activeSchool && user.activeOrganisationId === activeSchool.organisationId) {
        return next()
      }

      if (activeSchool && !user.activeOrganisationId) {
        user.activeOrganisationId = activeSchool.organisationId
        await user.save()
        return next()
      }
    }

    const replacementMembership = await Membership.query()
      .where('userId', user.id)
      .whereNull('disabledAt')
      .whereHas('school', (schoolQuery) => {
        if (user.activeOrganisationId && !disabledHere) {
          schoolQuery.where('organisationId', user.activeOrganisationId)
        }
      })
      .preload('school')
      .orderBy('id')
      .first()

    if (replacementMembership) {
      user.activeOrganisationId = replacementMembership.school.organisationId
      user.activeSchoolId = replacementMembership.schoolId
      await user.save()
      return next()
    }

    user.activeOrganisationId = null
    user.activeSchoolId = null
    await user.save()

    const disabledAnywhere = await Membership.query()
      .where('userId', user.id)
      .whereNotNull('disabledAt')
      .first()
    if (disabledAnywhere) {
      await ctx.auth.use('web').logout()
      ctx.session.flash('error', 'Your access has been turned off. Ask your school administrator.')
      return ctx.response.redirect().toRoute('sign_in_links.create')
    }

    return ctx.response.redirect().toRoute('schools.create')
  }
}
