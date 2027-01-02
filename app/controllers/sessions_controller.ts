import User from '#models/user'
import { PASSWORD_RESET_SESSION_KEY } from '#controllers/account_passwords_controller'
import { storeSessionValidator } from '#validators/sign_in_link'
import type { HttpContext } from '@adonisjs/core/http'
import { AGENT_RETURN_SESSION_KEY } from '#controllers/agent_oauth_controller'

/** After logging in, a member who was connecting an assistant goes back to approve it. */
function homeOrAgentReturn({ response, session }: HttpContext) {
  const back = session.pull(AGENT_RETURN_SESSION_KEY) as string | undefined
  return back?.startsWith('/oauth/authorize?')
    ? response.redirect(back)
    : response.redirect().toRoute('home')
}

export default class SessionsController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/login', {})
  }

  async store(ctx: HttpContext) {
    const { request, auth, response, session } = ctx
    if (request.method() === 'POST') {
      const { email, password } = await request.validateUsing(storeSessionValidator)
      const user = await User.verifyCredentials(email, password)

      await auth.use('web').login(user)

      if (user.mustChangePassword) {
        return response.redirect().toRoute('account_passwords.edit')
      }
      return homeOrAgentReturn(ctx)
    }

    if (!request.hasValidSignature()) {
      session.flash('error', 'This sign-in link has expired. Request a new one.')
      return response.redirect().toRoute('sign_in_links.create')
    }

    const { email, reset, stamp } = request.qs() as {
      email: string
      reset?: string
      stamp?: string
    }
    const user = await User.firstOrCreate({ email })

    if (reset && stamp !== user.passwordResetStamp()) {
      session.flash('error', 'This password link has already been used. Request a new one.')
      // A signed-in member (who asked from the sidebar) goes back to the app, not to sign in.
      return response
        .redirect()
        .toRoute((await auth.use('web').check()) ? 'home' : 'sign_in_links.create')
    }

    await auth.use('web').login(user)

    if (reset) {
      // The signed link proves the inbox. The stamp ties the session to the
      // current password, so the link allows one change only.
      session.put(PASSWORD_RESET_SESSION_KEY, user.passwordResetStamp())
      return response.redirect().toRoute('account_passwords.edit')
    }
    if (user.mustChangePassword) {
      return response.redirect().toRoute('account_passwords.edit')
    }
    if (!user.isProfileComplete) {
      return response.redirect().toRoute('accounts.edit')
    }
    return homeOrAgentReturn(ctx)
  }

  async destroy({ auth, response }: HttpContext) {
    await auth.use('web').logout()
    return response.redirect().toRoute('sign_in_links.create')
  }
}
