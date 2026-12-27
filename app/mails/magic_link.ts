import { appUrl } from '#config/app'
import User from '#models/user'
import { BaseMail } from '@adonisjs/mail'
import { signedUrlFor } from '@adonisjs/core/services/url_builder'

export default class MagicLinkMail extends BaseMail {
  subject = 'Your sign-in link'

  constructor(
    private email: string,
    private reset = false
  ) {
    super()
  }

  async prepare() {
    // A reset link carries the current password stamp, so it works for one change only.
    const stamp = this.reset
      ? ((await User.findBy('email', this.email))?.passwordResetStamp() ??
        new User().passwordResetStamp())
      : undefined
    const verifyUrl = signedUrlFor('auth.verify', [], {
      expiresIn: '15 minutes',
      prefixUrl: appUrl,
      // Signed with the email, so the reset flag cannot be added to an ordinary link.
      qs: { email: this.email, ...(stamp ? { reset: 1, stamp } : {}) },
    })

    this.message
      .to(this.email)
      .htmlView('emails/magic_link_html', { verifyUrl })
      .textView('emails/magic_link_text', { verifyUrl })
  }
}
