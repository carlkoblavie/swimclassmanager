import { Exception } from '@adonisjs/core/exceptions'

/**
 * Raised when `CurriculumClassMoveService` refuses a move or a link repair.
 * Every reason is in `problems` and the message lists them all; nothing was
 * changed.
 */
export default class CurriculumClassMoveException extends Exception {
  static status = 422
  static code = 'E_CURRICULUM_CLASS_MOVE'

  constructor(
    public problems: string[],
    heading = 'Cannot move the class'
  ) {
    super(`${heading}:\n- ${problems.join('\n- ')}`)
  }
}
