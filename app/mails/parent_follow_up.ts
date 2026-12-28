import env from '#start/env'
import { BaseMail } from '@adonisjs/mail'

/**
 * A school's note to a parent whose child keeps missing lessons. It goes out from the app's
 * address under the school's name, and replies reach the staff member who sent it.
 */
export default class ParentFollowUpMail extends BaseMail {
  constructor(
    private to: string,
    private schoolName: string,
    private replyToEmail: string,
    subject: string,
    private body: string
  ) {
    super()
    this.subject = subject
  }

  prepare() {
    this.message
      .to(this.to)
      .from(env.get('MAIL_FROM_ADDRESS'), `${this.schoolName} via Swim Class Manager`)
      .replyTo(this.replyToEmail)
      .text(this.body)
  }
}
