import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { DateTime } from 'luxon'
import AgentClient from '#models/agent_client'
import AgentCode from '#models/agent_code'
import AgentGrant from '#models/agent_grant'
import Membership from '#models/membership'
import { permissions } from '#start/permissions'

const ACCESS_TTL = { hours: 1 }
const REFRESH_TTL = { days: 30 }
const CODE_TTL = { minutes: 10 }
const TEST_TOKEN_TTL = { days: 30 }

/** An OAuth error, sent to the client as `{ error, error_description }`. */
export class OAuthError extends Error {
  readonly error: string
  readonly status: number

  constructor(code: string, description: string, status = 400) {
    super(description)
    this.error = code
    this.status = status
  }
}

export type Tokens = {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token?: string
}

const secret = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

/** Only https redirects, or http on the member's own machine (for desktop apps and tests). */
function allowedRedirect(uri: string) {
  try {
    const url = new URL(uri)
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    )
  } catch {
    return false
  }
}

/** Whether the member may connect an assistant now: active membership holding agent.connect. */
export async function canConnect(membership: Membership) {
  if (membership.disabledAt) return false
  const access = await permissions.createAccessFor(membership)
  return access.allows('agent.connect')
}

/**
 * OAuth 2.1 for agent access, as MCP clients such as Claude connectors expect: dynamic client
 * registration, authorization codes with PKCE (S256), short-lived access tokens and rotating
 * refresh tokens. Only hashes of codes and tokens are stored.
 */
export default class AgentAuthService {
  async registerClient(input: { name?: unknown; redirectUris?: unknown }): Promise<AgentClient> {
    const uris = Array.isArray(input.redirectUris) ? input.redirectUris : []
    if (
      uris.length === 0 ||
      uris.length > 10 ||
      !uris.every((uri) => typeof uri === 'string' && allowedRedirect(uri))
    ) {
      throw new OAuthError('invalid_redirect_uri', 'Give one to ten https redirect URIs.')
    }
    const name =
      typeof input.name === 'string' && input.name.trim()
        ? input.name.trim().slice(0, 200)
        : 'AI assistant'
    return AgentClient.create({
      clientId: secret('scmc_'),
      name,
      redirectUris: JSON.stringify(uris),
    })
  }

  /** The client and redirect URI of an authorization request, or an error to show the member. */
  async clientFor(clientId: string, redirectUri: string): Promise<AgentClient> {
    const client = await AgentClient.findBy('clientId', clientId)
    if (!client) {
      throw new OAuthError('invalid_client', 'This app is not registered with Swim Class Manager.')
    }
    if (!client.redirectUriList.includes(redirectUri)) {
      throw new OAuthError(
        'invalid_request',
        'This app asked to return to an address it did not register.'
      )
    }
    return client
  }

  async createCode(input: {
    client: AgentClient
    membership: Membership
    redirectUri: string
    codeChallenge: string
  }): Promise<string> {
    const code = secret('scmo_')
    await AgentCode.create({
      codeHash: hash(code),
      agentClientId: input.client.id,
      membershipId: input.membership.id,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      expiresAt: DateTime.now().plus(CODE_TTL),
    })
    return code
  }

  async exchangeCode(input: {
    code: string
    codeVerifier: string
    redirectUri: string
    clientId: string
  }): Promise<Tokens> {
    const stored = await AgentCode.query()
      .where('codeHash', hash(input.code))
      .preload('agentClient')
      .first()
    if (!stored || stored.usedAt || stored.expiresAt < DateTime.now()) {
      throw new OAuthError('invalid_grant', 'This sign-in code is invalid, used or expired.')
    }
    // Spend the code first, so a replay fails even if the checks below do.
    stored.usedAt = DateTime.now()
    await stored.save()
    const challenge = createHash('sha256').update(input.codeVerifier).digest('base64url')
    if (
      stored.agentClient.clientId !== input.clientId ||
      stored.redirectUri !== input.redirectUri ||
      !sameText(challenge, stored.codeChallenge)
    ) {
      throw new OAuthError('invalid_grant', 'This sign-in code does not match the request.')
    }
    const membership = await Membership.query()
      .where('id', stored.membershipId)
      .preload('roles')
      .firstOrFail()
    if (!(await canConnect(membership))) {
      throw new OAuthError('access_denied', 'This member can no longer connect an assistant.')
    }
    return this.issue(membership.id, stored.agentClient)
  }

  async refresh(input: { refreshToken: string; clientId: string }): Promise<Tokens> {
    const grant = await AgentGrant.query()
      .where('refreshTokenHash', hash(input.refreshToken))
      .preload('agentClient')
      .preload('membership', (membershipQuery) => membershipQuery.preload('roles'))
      .first()
    if (
      !grant ||
      grant.revokedAt ||
      !grant.refreshExpiresAt ||
      grant.refreshExpiresAt < DateTime.now() ||
      grant.agentClient?.clientId !== input.clientId
    ) {
      throw new OAuthError('invalid_grant', 'This connection has ended. Connect again.')
    }
    if (!(await canConnect(grant.membership))) {
      throw new OAuthError('access_denied', 'This member can no longer connect an assistant.')
    }
    const accessToken = secret('scma_')
    const refreshToken = secret('scmr_')
    await grant
      .merge({
        accessTokenHash: hash(accessToken),
        accessExpiresAt: DateTime.now().plus(ACCESS_TTL),
        refreshTokenHash: hash(refreshToken),
        refreshExpiresAt: DateTime.now().plus(REFRESH_TTL),
      })
      .save()
    return tokens(accessToken, refreshToken)
  }

  /** The live connection behind a bearer token, with its member, or null. */
  async authenticate(bearer: string): Promise<AgentGrant | null> {
    const grant = await AgentGrant.query()
      .where('accessTokenHash', hash(bearer))
      .whereNull('revokedAt')
      .where('accessExpiresAt', '>', DateTime.now().toSQL()!)
      .preload('membership', (membershipQuery) =>
        membershipQuery.preload('roles').preload('user').preload('school')
      )
      .first()
    if (!grant || !(await canConnect(grant.membership))) {
      return null
    }
    grant.lastUsedAt = DateTime.now()
    await grant.save()
    return grant
  }

  /** A token for testing the tools from a script; never needed by members. */
  async createTestToken(membership: Membership): Promise<string> {
    const accessToken = secret('scma_')
    await AgentGrant.create({
      membershipId: membership.id,
      agentClientId: null,
      name: 'Test token',
      accessTokenHash: hash(accessToken),
      accessExpiresAt: DateTime.now().plus(TEST_TOKEN_TTL),
    })
    return accessToken
  }

  private async issue(membershipId: number, client: AgentClient): Promise<Tokens> {
    const accessToken = secret('scma_')
    const refreshToken = secret('scmr_')
    await AgentGrant.create({
      membershipId,
      agentClientId: client.id,
      name: client.name,
      accessTokenHash: hash(accessToken),
      accessExpiresAt: DateTime.now().plus(ACCESS_TTL),
      refreshTokenHash: hash(refreshToken),
      refreshExpiresAt: DateTime.now().plus(REFRESH_TTL),
    })
    return tokens(accessToken, refreshToken)
  }
}

function tokens(accessToken: string, refreshToken: string): Tokens {
  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: refreshToken,
  }
}

function sameText(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
