import env from '#start/env'
import { BaseMail } from '@adonisjs/mail'

/** Tells a head coach (or administrator) that an instructor's lesson plan is ready for review. */
export default class LessonReviewRequestMail extends BaseMail {
  constructor(
    private to: string,
    private schoolName: string,
    private submitterName: string,
    private lessonLabel: string,
    private lessonUrl: string
  ) {
    super()
    this.subject = `Lesson plan ready for review: ${lessonLabel}`
  }

  prepare() {
    this.message
      .to(this.to)
      .from(env.get('MAIL_FROM_ADDRESS'), `${this.schoolName} via Swim Class Manager`)
      .text(
        [
          `${this.submitterName} has submitted a lesson plan for review.`,
          '',
          this.lessonLabel,
          '',
          `Open the draft to approve it or send it back with a note:`,
          this.lessonUrl,
        ].join('\n')
      )
  }
}
