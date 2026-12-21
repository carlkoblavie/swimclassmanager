import { Exception } from '@adonisjs/core/exceptions'

/**
 * Raised when `CurriculumStageMergeService.merge` refuses. Every reason is in
 * `problems` and the message lists them all; nothing was changed.
 */
export default class CurriculumStageMergeException extends Exception {
  static status = 422
  static code = 'E_CURRICULUM_STAGE_MERGE'

  constructor(public problems: string[]) {
    super(`Cannot merge the stages:\n- ${problems.join('\n- ')}`)
  }
}
