import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'

export default class PlanAuthoringException extends Exception {
  static status = 400
  static code = 'E_PLAN_AUTHORING'

  constructor(message = 'Unable to save the plan.') {
    super(message)
  }

  async handle(_error: this, ctx: HttpContext) {
    ctx.session.flashAll()
    ctx.session.flash('error', this.message)
    return ctx.response.redirect().back()
  }
}
