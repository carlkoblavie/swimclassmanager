import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { appUrl } from '#config/app'
import AgentAuthService from '#services/agent_auth_service'
import { buildAgentServer } from '#services/agent_mcp_server'

/**
 * The MCP endpoint. Stateless: each POST authenticates its bearer token and gets a fresh server
 * and transport, so nothing is kept between requests.
 */
export default class AgentMcpController {
  @inject()
  async handle({ request, response }: HttpContext, auth: AgentAuthService) {
    const bearer = request.header('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    const grant = bearer ? await auth.authenticate(bearer) : null
    if (!grant) {
      const challenge = `Bearer resource_metadata="${appUrl}/.well-known/oauth-protected-resource"`
      response.header(
        'WWW-Authenticate',
        bearer ? `${challenge}, error="invalid_token"` : challenge
      )
      return response.unauthorized({ error: 'invalid_token' })
    }
    if (request.method() !== 'POST') {
      // No server-sent event streams or sessions in stateless mode.
      return response.status(405).header('Allow', 'POST').send({ error: 'method_not_allowed' })
    }

    const server = buildAgentServer(grant)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    const res = response.response
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request.request, res, request.body())
  }
}
