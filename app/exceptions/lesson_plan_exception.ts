import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'

export default class LessonPlanException extends Exception {
  static status = 400
  static code = 'E_LESSON_PLAN'

  async handle(_error: this, ctx: HttpContext) {
    ctx.session.flash('error', this.message)
    return ctx.response.redirect().back()
  }
}
