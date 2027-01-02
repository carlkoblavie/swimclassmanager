import { createHash, randomBytes } from 'node:crypto'
import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { SchoolFactory } from '#database/factories/school_factory'
import { UserFactory } from '#database/factories/user_factory'
import { joinSchool, seedRoles } from '#tests/helpers'
import { RoleName } from '#values/role'

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'

test.group('Agent access', (group) => {
  group.each.setup(async () => {
    await testUtils.db().truncate()
    await seedRoles()
  })

  test('an admin connects an assistant with OAuth, it calls a tool over MCP, and disconnecting ends it', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const teacher = await UserFactory.apply('completed').create()
    await joinSchool(teacher, school, RoleName.TEACHER)

    await browserContext.loginAs(admin)
    const page = await visit(route('agent_access.index'))
    const registered = await page.request.post('/oauth/register', {
      data: { client_name: 'Claude', redirect_uris: [CALLBACK] },
    })
    assert.equal(registered.status(), 201)
    const { client_id: clientId } = (await registered.json()) as { client_id: string }

    const verifier = randomBytes(32).toString('base64url')
    const authorizeUrl = route('agent_oauth.authorize', [], {
      qs: {
        response_type: 'code',
        client_id: clientId,
        redirect_uri: CALLBACK,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        state: 'st-1',
      },
    })
    let callback: URL | null = null
    await browserContext.route(`${CALLBACK}**`, (request) => {
      callback = new URL(request.request().url())
      return request.fulfill({ body: 'ok' })
    })
    const approval = await visit(authorizeUrl)
    await approval.assertVisible(approval.getByRole('heading', { name: 'Connect Claude?' }))
    await approval.getByRole('button', { name: 'Connect', exact: true }).click()
    await approval.waitForURL(`${CALLBACK}**`)
    assert.equal(callback!.searchParams.get('state'), 'st-1')
    const code = callback!.searchParams.get('code')!

    const exchange = async () =>
      approval.request.post('/oauth/token', {
        form: {
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: CALLBACK,
          client_id: clientId,
        },
      })
    const tokenResponse = await exchange()
    assert.equal(tokenResponse.status(), 200)
    const tokens = (await tokenResponse.json()) as { access_token: string }
    // A sign-in code works once.
    assert.equal((await exchange()).status(), 400)

    const whoAmI = () =>
      approval.request.post('/mcp', {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          Accept: 'application/json, text/event-stream',
        },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'who_am_i', arguments: {} },
        },
      })
    const called = await whoAmI()
    assert.equal(called.status(), 200)
    assert.include(await called.text(), school.name)

    const settings = await visit(route('agent_access.index'))
    await settings.getByRole('button', { name: 'Disconnect' }).click()
    await settings.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click()
    await settings.assertVisible(settings.getByText('Disconnected Claude.'))
    assert.equal((await whoAmI()).status(), 401)

    // Only administrators can connect during the pilot.
    await browserContext.loginAs(teacher)
    const refused = await visit(authorizeUrl)
    await refused.assertVisible(refused.getByText('only administrators can connect'))
  })
})
