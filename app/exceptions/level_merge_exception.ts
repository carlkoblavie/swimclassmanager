import { Exception } from '@adonisjs/core/exceptions'

/**
 * Raised when `LevelMergeService.merge` refuses. Every reason is in
 * `problems` and the message lists them all; nothing was changed.
 */
export default class LevelMergeException extends Exception {
  static status = 422
  static code = 'E_LEVEL_MERGE'

  constructor(public problems: string[]) {
    super(`Cannot merge the levels:\n- ${problems.join('\n- ')}`)
  }
}
