import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Invitation from '#models/invitation'
import User from '#models/user'
import InvitationAcceptanceService from '#services/invitation_acceptance_service'

export default class MembershipsController {
  @inject()
  async store(
    { params, auth, response, session }: HttpContext,
    invitationAcceptance: InvitationAcceptanceService
  ) {
    const invitation = await Invitation.query()
      .where('token', params.token)
      .preload('role')
      .preload('school', (schoolQuery) => schoolQuery.preload('organisation'))
      .first()

    if (!invitation || (invitation.isPending && invitation.isExpired)) {
      session.flash(
        'error',
        'This invitation has expired. Ask the person who invited you for a new one.'
      )
      return response.redirect().toRoute('sign_in_links.create')
    }

    // The link sets up the account once. After the invitee has chosen their password it
    // no longer signs anyone in: they sign in with that password or a sign-in link.
    if (!invitation.isPending) {
      const existing = await User.findBy('email', invitation.email)
      if (existing && !existing.mustChangePassword) {
        session.flash(
          'success',
          'This invitation has already been used. Sign in with your email and password.'
        )
        return response.redirect().toRoute('sign_in_links.create')
      }
    }

    const user = await invitationAcceptance.accept(invitation)
    await auth.use('web').login(user)

    return response.redirect().toRoute('home')
  }
}
