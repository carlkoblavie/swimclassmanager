import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import AgentAction from '#models/agent_action'
import AgentGrant from '#models/agent_grant'
import Membership from '#models/membership'

async function ownMembership(userId: number, schoolId: number) {
  return Membership.query().where('userId', userId).where('schoolId', schoolId).firstOrFail()
}

const when = (value: DateTime | null) =>
  value ? value.setZone('Africa/Accra').toFormat('d LLL yyyy, HH:mm') : null

/** Settings → Agent access: the member's assistant connections and what they did. */
export default class AgentAccessController {
  async index({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const membership = await ownMembership(user.id, user.activeSchoolId!)
    const grants = await AgentGrant.query()
      .where('membershipId', membership.id)
      .whereNull('revokedAt')
      .orderBy('id', 'desc')
    const actions = await AgentAction.query()
      .where('membershipId', membership.id)
      .preload('agentGrant')
      .orderBy('id', 'desc')
      .limit(50)
    return inertia.render('agent/access', {
      connections: grants.map((grant) => ({
        id: grant.id,
        name: grant.name,
        connectedOn: when(grant.createdAt)!,
        lastUsed: when(grant.lastUsedAt),
        // A connection ends when its refresh token (or a test token) runs out.
        expired: (grant.refreshExpiresAt ?? grant.accessExpiresAt) < DateTime.now(),
      })),
      actions: actions.map((action) => ({
        id: action.id,
        at: when(action.createdAt)!,
        summary: action.summary,
        connection: action.agentGrant?.name ?? 'Removed connection',
      })),
    })
  }

  async revoke({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const membership = await ownMembership(user.id, user.activeSchoolId!)
    const grant = await AgentGrant.query()
      .where('id', params.id)
      .where('membershipId', membership.id)
      .whereNull('revokedAt')
      .firstOrFail()
    grant.revokedAt = DateTime.now()
    await grant.save()
    session.flash('success', `Disconnected ${grant.name}.`)
    return response.redirect().back()
  }
}
