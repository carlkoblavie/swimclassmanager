import { Exception } from '@adonisjs/core/exceptions'

/**
 * Raised when `PlanRenameService.rename` refuses. Every reason is in
 * `problems` and the message lists them all; nothing was changed.
 */
export default class PlanRenameException extends Exception {
  static status = 422
  static code = 'E_PLAN_RENAME'

  constructor(public problems: string[]) {
    super(`Cannot rename the plans:\n- ${problems.join('\n- ')}`)
  }
}
