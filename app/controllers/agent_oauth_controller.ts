import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { appUrl } from '#config/app'
import Membership from '#models/membership'
import AgentAuthService, { OAuthError, canConnect } from '#services/agent_auth_service'

/** Where a member signing in to connect an assistant returns to after logging in. */
export const AGENT_RETURN_SESSION_KEY = 'agent_authorize_return'

type AuthorizeRequest = {
  clientId: string
  redirectUri: string
  codeChallenge: string
  state: string | null
}

function activeMembership(userId: number, schoolId: number | null) {
  if (!schoolId) return null
  return Membership.query()
    .where('userId', userId)
    .where('schoolId', schoolId)
    .whereNull('disabledAt')
    .preload('roles')
    .preload('school')
    .first()
}

function backTo(redirectUri: string, params: Record<string, string | null>) {
  const url = new URL(redirectUri)
  for (const [key, value] of Object.entries(params)) {
    if (value !== null) url.searchParams.set(key, value)
  }
  return url.toString()
}

function oauthError(response: HttpContext['response'], error: unknown) {
  if (error instanceof OAuthError) {
    return response
      .status(error.status)
      .header('Cache-Control', 'no-store')
      .send({ error: error.error, error_description: error.message })
  }
  throw error
}

/**
 * OAuth for agent access: the metadata MCP clients discover, client registration, the page where
 * a member approves a connection, and the token endpoint.
 */
export default class AgentOauthController {
  /** RFC 9728: where the MCP endpoint's sign-in lives. */
  protectedResource({ response }: HttpContext) {
    return response.send({
      resource: `${appUrl}/mcp`,
      authorization_servers: [appUrl],
      bearer_methods_supported: ['header'],
      resource_name: 'Swim Class Manager',
      scopes_supported: ['offline_access'],
    })
  }

  /** RFC 8414: the sign-in endpoints and what they support. */
  authorizationServer({ response }: HttpContext) {
    return response.send({
      issuer: appUrl,
      authorization_endpoint: `${appUrl}/oauth/authorize`,
      token_endpoint: `${appUrl}/oauth/token`,
      registration_endpoint: `${appUrl}/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      // Every connection gets a refresh token. ChatGPT only keeps a connection alive past its
      // first hour when the server lists offline_access here.
      scopes_supported: ['offline_access'],
    })
  }

  /** RFC 7591: an app registers itself as a public client. */
  @inject()
  async register({ request, response }: HttpContext, auth: AgentAuthService) {
    try {
      const client = await auth.registerClient({
        name: request.input('client_name'),
        redirectUris: request.input('redirect_uris'),
      })
      return response.status(201).send({
        client_id: client.clientId,
        client_id_issued_at: Math.floor(client.createdAt.toSeconds()),
        client_name: client.name,
        redirect_uris: client.redirectUriList,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      })
    } catch (error) {
      return oauthError(response, error)
    }
  }

  /** The page where a signed-in member approves or declines connecting an assistant. */
  @inject()
  async authorize(
    { auth, request, response, session, inertia }: HttpContext,
    agents: AgentAuthService
  ) {
    const qs = request.qs() as Record<string, string | undefined>
    const requested: AuthorizeRequest = {
      clientId: qs.client_id ?? '',
      redirectUri: qs.redirect_uri ?? '',
      codeChallenge: qs.code_challenge ?? '',
      state: qs.state ?? null,
    }
    let clientName: string
    try {
      const client = await agents.clientFor(requested.clientId, requested.redirectUri)
      clientName = client.name
      if (
        qs.response_type !== 'code' ||
        !requested.codeChallenge ||
        qs.code_challenge_method !== 'S256'
      ) {
        throw new OAuthError('invalid_request', 'This app sent an incomplete sign-in request.')
      }
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error
      return inertia.render('agent/authorize', { problem: error.message, request: null })
    }

    if (!(await auth.use('web').check())) {
      session.put(AGENT_RETURN_SESSION_KEY, request.url(true))
      return response.redirect().toRoute('sign_in_links.create')
    }
    const user = auth.getUserOrFail()
    const membership = await activeMembership(user.id, user.activeSchoolId)
    if (!membership || !(await canConnect(membership))) {
      return inertia.render('agent/authorize', {
        problem: 'For now, only administrators can connect an AI assistant to Swim Class Manager.',
        request: null,
      })
    }
    return inertia.render('agent/authorize', {
      problem: null,
      request: {
        ...requested,
        clientName,
        schoolName: membership.school.name,
        memberName: user.fullName || user.email,
      },
    })
  }

  /** The member's answer: back to the app with a one-time code, or with access_denied. */
  @inject()
  async decide({ auth, request, inertia }: HttpContext, agents: AgentAuthService) {
    const user = auth.getUserOrFail()
    const requested: AuthorizeRequest = {
      clientId: String(request.input('clientId', '')),
      redirectUri: String(request.input('redirectUri', '')),
      codeChallenge: String(request.input('codeChallenge', '')),
      state: request.input('state') ?? null,
    }
    const client = await agents.clientFor(requested.clientId, requested.redirectUri)
    if (request.input('decision') !== 'allow') {
      return inertia.location(
        backTo(requested.redirectUri, { error: 'access_denied', state: requested.state })
      )
    }
    const membership = await activeMembership(user.id, user.activeSchoolId)
    if (!membership || !(await canConnect(membership)) || !requested.codeChallenge) {
      return inertia.location(
        backTo(requested.redirectUri, { error: 'access_denied', state: requested.state })
      )
    }
    const code = await agents.createCode({
      client,
      membership,
      redirectUri: requested.redirectUri,
      codeChallenge: requested.codeChallenge,
    })
    return inertia.location(backTo(requested.redirectUri, { code, state: requested.state }))
  }

  /** Swaps a sign-in code or a refresh token for new tokens. */
  @inject()
  async token({ request, response }: HttpContext, agents: AgentAuthService) {
    try {
      const grantType = request.input('grant_type')
      const clientId = String(request.input('client_id', ''))
      const tokens =
        grantType === 'authorization_code'
          ? await agents.exchangeCode({
              code: String(request.input('code', '')),
              codeVerifier: String(request.input('code_verifier', '')),
              redirectUri: String(request.input('redirect_uri', '')),
              clientId,
            })
          : grantType === 'refresh_token'
            ? await agents.refresh({
                refreshToken: String(request.input('refresh_token', '')),
                clientId,
              })
            : null
      if (!tokens) {
        throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')
      }
      return response.header('Cache-Control', 'no-store').send(tokens)
    } catch (error) {
      return oauthError(response, error)
    }
  }
}
