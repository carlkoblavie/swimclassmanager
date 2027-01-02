import { AgentClientSchema } from '#database/schema'

/** An app (such as Claude) that registered itself to sign members in to agent access. */
export default class AgentClient extends AgentClientSchema {
  get redirectUriList(): string[] {
    return JSON.parse(this.redirectUris) as string[]
  }
}
