import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'

export default class LevelCurriculumException extends Exception {
  static status = 400
  static code = 'E_LEVEL_CURRICULUM'

  constructor(message = 'Unable to link this curriculum.') {
    super(message)
  }

  async handle(_error: this, ctx: HttpContext) {
    ctx.session.flashAll()
    ctx.session.flash('error', this.message)
    return ctx.response.redirect().back()
  }
}
