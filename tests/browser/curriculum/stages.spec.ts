import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function curriculumWithStages(organisationId: number, names: string[]) {
  const curriculum = await Curriculum.create({ organisationId, name: 'Learn to Swim' })
  const stages: CurriculumStage[] = []
  for (const [index, name] of names.entries()) {
    stages.push(
      await CurriculumStage.create({ curriculumId: curriculum.id, name, position: index + 1 })
    )
  }
  return { curriculum, stages }
}

test.group('Curriculum stages', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('add stages in order', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { curriculum } = await curriculumWithStages(school.organisationId, [])
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await page.getByRole('button', { name: 'Add stage 1' }).click()
    await page.getByLabel('Stage name').fill('Water confidence')
    await page.getByRole('button', { name: 'Add stage', exact: true }).click()
    await page.assertVisible(page.getByText('STAGE 1', { exact: true }))
    await page.assertVisible(page.getByText('Water confidence', { exact: true }))

    await page.getByRole('button', { name: 'Add stage 2' }).click()
    await page.getByLabel('Stage name').fill('Floating')
    await page.getByRole('button', { name: 'Add stage', exact: true }).click()
    await page.assertVisible(page.getByText('STAGE 2', { exact: true }))
    await page.assertVisible(page.getByText('Floating', { exact: true }))

    const stages = await CurriculumStage.query().orderBy('position')
    assert.deepEqual(
      stages.map((stage) => [stage.position, stage.name]),
      [
        [1, 'Water confidence'],
        [2, 'Floating'],
      ]
    )
    // the side tree lists both under the curriculum
    await page.assertVisible(page.getByText('1. Water confidence', { exact: true }))
    await page.assertVisible(page.getByText('2. Floating', { exact: true }))
  })

  test('stage view', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, [
      'Water confidence',
      'Floating',
    ])
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[1].id }))
    await page.assertVisible('text=Stage 2 of 2')
    await page.assertVisible(page.getByRole('heading', { name: 'Floating' }))
    await page.assertVisible('text=No classes yet')
    // lessons belong to Programs, not the curriculum
    await page.assertNotVisible(page.getByRole('main').getByText(/lessons?\b/i))
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await page.assertVisible(crumbs.getByRole('link', { name: 'Learn to Swim', exact: true }))
    await page.assertVisible(crumbs.getByText('Stage 2 · Floating', { exact: true }))
  })

  test('move a stage earlier', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, ['Water', 'Floating'])
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[1].id }))
    await page.assertVisible('text=Stage 2 of 2')
    await page.assertDisabled(page.getByRole('button', { name: 'Move later' }))
    await page.getByRole('button', { name: 'Move earlier' }).click()
    await page.assertVisible('text=Stage 1 of 2')
    await page.assertDisabled(page.getByRole('button', { name: 'Move earlier' }))

    await stages[0].refresh()
    await stages[1].refresh()
    assert.equal(stages[1].position, 1)
    assert.equal(stages[0].position, 2)
  })

  test('rename and move in one request apply together', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, ['Water', 'Floating'])
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[1].id }))
    await page.assertVisible('text=Stage 2 of 2')
    const url = urlFor('curriculum_stages.update', { id: stages[1].id })
    // The redirect back is not followed: a successful write answers with a redirect.
    const outcome = await page.evaluate(async (target) => {
      // Runs in the browser; the server tsconfig has no DOM lib.
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      const res = await fetch(target, {
        method: 'PUT',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: JSON.stringify({ name: 'Floating basics', move: 'earlier' }),
      })
      return res.type
    }, url)
    assert.equal(outcome, 'opaqueredirect')

    await stages[0].refresh()
    await stages[1].refresh()
    assert.equal(stages[1].name, 'Floating basics')
    assert.equal(stages[1].position, 1)
    assert.equal(stages[0].position, 2)
  })

  test('delete a stage closes the gap', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { curriculum, stages } = await curriculumWithStages(school.organisationId, [
      'One',
      'Two',
      'Three',
    ])
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Delete stage' }).click()
    await page.assertVisible(page.getByRole('heading', { name: 'Learn to Swim' }))

    const remaining = await CurriculumStage.query()
      .where('curriculumId', curriculum.id)
      .orderBy('position')
    assert.deepEqual(
      remaining.map((stage) => [stage.position, stage.name]),
      [
        [1, 'Two'],
        [2, 'Three'],
      ]
    )
  })

  test('another organisation cannot reach these stages', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school } = await administrator()
    const { curriculum, stages } = await curriculumWithStages(school.organisationId, ['One'])
    const { user: outsider } = await administrator()
    await browserContext.loginAs(outsider)

    const page = await visit(route('home'))
    const response = await page.goto(route('curriculum_stages.show', { id: stages[0].id }))
    assert.equal(response?.status(), 404)

    await page.goto(route('home'))
    const url = urlFor('curriculum_stages.update', { id: stages[0].id })
    assert.equal(await sendPageRequest(page, 'PUT', url, { name: 'Hijacked' }), 404)
    assert.equal(await sendPageRequest(page, 'DELETE', url), 404)

    const storeUrl = urlFor('curriculum_stages.store', { curriculumId: curriculum.id })
    const storeStatus = await page.evaluate(async (target) => {
      // Runs in the browser; the server tsconfig has no DOM lib.
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      const res = await fetch(target, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: JSON.stringify({ name: 'Sneaky' }),
      })
      return res.status
    }, storeUrl)
    assert.equal(storeStatus, 404)

    await stages[0].refresh()
    assert.equal(stages[0].name, 'One')
    assert.lengthOf(await CurriculumStage.all(), 1)
  })
})
