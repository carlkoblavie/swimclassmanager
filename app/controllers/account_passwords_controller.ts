import mail from '@adonisjs/mail/services/main'
import MagicLinkMail from '#mails/magic_link'
import { updatePasswordValidator } from '#validators/sign_in_link'
import type User from '#models/user'
import type { HttpContext } from '@adonisjs/core/http'

/** Set by a password reset link, so a signed-in session alone cannot change the password. */
export const PASSWORD_RESET_SESSION_KEY = 'passwordResetVerified'

export default class AccountPasswordsController {
  /** Email the signed-in member a link that opens the change-password page. */
  async request({ auth, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    await mail.sendLater(new MagicLinkMail(user.email, true))

    session.flash('success', `We emailed ${user.email} a link to change your password.`)
    return response.redirect().back()
  }

  async edit({ auth, inertia, response, session }: HttpContext) {
    if (!this.allowed(auth.getUserOrFail(), session)) {
      return this.refuse(response, session)
    }
    return inertia.render('account/change_password', {})
  }

  async update({ auth, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    if (!this.allowed(user, session)) {
      return this.refuse(response, session)
    }
    const { password } = await request.validateUsing(updatePasswordValidator)

    await user.changePassword(password)
    session.forget(PASSWORD_RESET_SESSION_KEY)

    session.flash('success', 'Password updated')
    return response.redirect().toRoute('home')
  }

  /** A required change (temporary password) or a verified reset link. */
  protected allowed(user: User, session: HttpContext['session']) {
    return (
      user.mustChangePassword ||
      session.get(PASSWORD_RESET_SESSION_KEY) === user.passwordResetStamp()
    )
  }

  protected refuse(response: HttpContext['response'], session: HttpContext['session']) {
    session.flash('error', 'Use Change password in the menu to get an email link first.')
    return response.redirect().toRoute('home')
  }
}
