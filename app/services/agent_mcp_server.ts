import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type AgentGrant from '#models/agent_grant'

/**
 * The MCP server an agent talks to, built per request for one connection. Every tool acts with
 * the connection's member, in their school, with their permissions.
 */
export function buildAgentServer(grant: AgentGrant): McpServer {
  const server = new McpServer({ name: 'swim-class-manager', version: '1.0.0' })
  const membership = grant.membership

  server.registerTool(
    'who_am_i',
    {
      title: 'Who am I',
      description:
        'The Swim Class Manager member this connection acts as: their name, school and roles. ' +
        'Call it to confirm the connection works or before acting for the member.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const user = membership.user
      const roles = membership.roles.map((role) => role.name)
      const name = user.fullName || user.email
      return {
        content: [
          {
            type: 'text',
            text: `Connected as ${name} (${user.email}) at ${membership.school.name}. Roles: ${roles.join(', ') || 'none'}.`,
          },
        ],
        structuredContent: { name, email: user.email, school: membership.school.name, roles },
      }
    }
  )

  return server
}
