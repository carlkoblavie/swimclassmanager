import { appUrl } from '#config/app'
import { BaseMail } from '@adonisjs/mail'
import router from '@adonisjs/core/services/router'

export default class InvitationMail extends BaseMail {
  constructor(
    private email: string,
    private token: string,
    private schoolName: string,
    private roleName: string
  ) {
    super()
  }

  prepare() {
    const acceptUrl = router.makeUrl(
      'memberships.store',
      { token: this.token },
      { prefixUrl: appUrl }
    )

    const view = {
      acceptUrl,
      loginUrl: router.makeUrl('sign_in_links.create', {}, { prefixUrl: appUrl }),
      email: this.email,
      schoolName: this.schoolName,
      roleName: this.roleName,
    }
    this.message
      .to(this.email)
      .subject(`Set up your Swim Class Manager account for ${this.schoolName}`)
      .htmlView('emails/invitation_html', view)
      .textView('emails/invitation_text', view)
  }
}
