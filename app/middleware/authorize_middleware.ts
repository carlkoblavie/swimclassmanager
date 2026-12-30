import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { AuthorizationResponse, errors } from '@adonisjs/bouncer'
import { permissions, type PermissionKey } from '#start/permissions'
import Membership from '#models/membership'

/**
 * Scope-membership authorization: the subject is the current user's membership
 * in their active school. Denies when they have no such membership or it lacks
 * the required permission.
 */
export default class AuthorizeMiddleware {
  /** `ability` may be a list: any one of the keys grants access (OR). */
  async handle(ctx: HttpContext, next: NextFn, ability: PermissionKey | PermissionKey[]) {
    const user = ctx.auth.getUserOrFail()

    const membership = await Membership.query()
      .where('schoolId', user.activeSchoolId!)
      .where('userId', user.id)
      .whereNull('disabledAt')
      .first()

    if (!membership) {
      throw new errors.E_AUTHORIZATION_FAILURE(AuthorizationResponse.deny('Access denied', 403))
    }

    const access = await permissions.createAccessFor(membership)
    const abilities = Array.isArray(ability) ? ability : [ability]
    if (!abilities.some((key) => access.allows(key))) {
      throw new errors.E_AUTHORIZATION_FAILURE(AuthorizationResponse.deny('Access denied', 403))
    }

    return next()
  }
}
