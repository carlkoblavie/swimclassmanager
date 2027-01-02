import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { AgentCodeSchema } from '#database/schema'
import AgentClient from '#models/agent_client'

/** A one-time OAuth sign-in code, exchanged for a connection. */
export default class AgentCode extends AgentCodeSchema {
  @belongsTo(() => AgentClient)
  declare agentClient: BelongsTo<typeof AgentClient>
}
