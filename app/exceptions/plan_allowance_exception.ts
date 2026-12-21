import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'

/** Scheduling a child onto lessons their plan for that cycle does not cover. */
export default class PlanAllowanceException extends Exception {
  static status = 400
  static code = 'E_PLAN_ALLOWANCE'

  constructor(message = 'This plan has no lessons left.') {
    super(message)
  }

  async handle(_error: this, ctx: HttpContext) {
    ctx.session.flashAll()
    ctx.session.flash('error', this.message)
    return ctx.response.redirect().back()
  }
}
