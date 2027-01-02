import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { AgentGrantSchema } from '#database/schema'
import AgentClient from '#models/agent_client'
import Membership from '#models/membership'

/** A member's connection from an AI assistant; acts with that member's permissions. */
export default class AgentGrant extends AgentGrantSchema {
  @belongsTo(() => Membership)
  declare membership: BelongsTo<typeof Membership>

  @belongsTo(() => AgentClient)
  declare agentClient: BelongsTo<typeof AgentClient>
}
