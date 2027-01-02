import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { AgentActionSchema } from '#database/schema'
import AgentGrant from '#models/agent_grant'

/** One change an agent made, for the action log. */
export default class AgentAction extends AgentActionSchema {
  @belongsTo(() => AgentGrant)
  declare agentGrant: BelongsTo<typeof AgentGrant>
}
