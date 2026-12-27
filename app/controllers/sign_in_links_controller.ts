import mail from '@adonisjs/mail/services/main'
import MagicLinkMail from '#mails/magic_link'
import { storeSignInLinkValidator } from '#validators/sign_in_link'
import type { HttpContext } from '@adonisjs/core/http'

export default class SignInLinksController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/login', {})
  }

  async store({ request, response, session }: HttpContext) {
    const { email, reset } = await request.validateUsing(storeSignInLinkValidator)

    await mail.sendLater(new MagicLinkMail(email, reset ?? false))

    session.flash(
      'success',
      reset
        ? 'Check your email for a link to set a new password.'
        : 'Check your email for a sign-in link.'
    )
    return response.redirect().toRoute('sign_in_links.create')
  }
}
