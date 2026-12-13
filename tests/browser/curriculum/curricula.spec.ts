import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

test.group('Curricula', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('administrators see Curriculum first under Accounts', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user } = await administrator()
    await browserContext.loginAs(user)

    const page = await visit(route('home'))
    const labels = await page.locator('nav a, aside a, [data-mantine-nav] a').allInnerTexts()
    const trimmed = labels.map((label) => label.trim())
    const activities = trimmed.indexOf('Activities')
    assert.isAbove(activities, -1)
    assert.equal(trimmed[activities + 1], 'Curriculum')
    assert.equal(trimmed[activities + 2], 'Members')
  })

  test('teachers do not see Curriculum', async ({ assert, visit, route, browserContext }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.TEACHER)
    await browserContext.loginAs(user)

    const page = await visit(route('home'))
    await page.assertVisible(page.getByRole('link', { name: 'Dashboard' }))
    await page.assertNotExists(page.getByRole('link', { name: 'Curriculum', exact: true }))

    const response = await page.goto(route('curricula.index'))
    assert.equal(response?.status(), 403)
  })

  test('empty state invites a first curriculum', async ({ visit, route, browserContext }) => {
    const { user } = await administrator()
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.index'))
    await page.assertVisible('text=No curricula yet')
    await page.getByRole('button', { name: 'New' }).first().click()
    await page.getByLabel('Curriculum name').fill('Learn to Swim')
    await page.getByRole('button', { name: 'Create curriculum' }).click()

    await page.assertVisible(page.getByRole('heading', { name: 'Learn to Swim' }))
    await page.assertVisible(page.getByText('Curriculum 1', { exact: true }))
    await page.assertVisible(page.getByTestId('stat-stages').getByText('0', { exact: true }))
    await page.assertVisible(page.getByTestId('stat-classes').getByText('0', { exact: true }))
    await page.assertVisible(page.getByTestId('stat-skills').getByText('Skills', { exact: true }))
    await page.assertVisible(page.getByTestId('stat-skills').getByText('0', { exact: true }))
    await page.assertVisible(page.getByTestId('stat-goals').getByText('Goals', { exact: true }))
    await page.assertVisible(page.getByTestId('stat-goals').getByText('0', { exact: true }))
    // lessons belong to Programs, not the curriculum
    await page.assertNotVisible(page.getByTestId('stat-lessons'))
    await page.assertNotVisible(page.getByTestId('stat-total-time'))
    await page.assertNotVisible(page.getByRole('main').getByText('Lessons', { exact: true }))
    await page.assertVisible('text=New learners start at stage 1')
    await page.assertVisible('text=Learners who clear the final class finish this curriculum')
    await page.assertVisible(page.getByRole('button', { name: 'Add stage 1' }))
  })

  test('there is no Import from a Program', async ({ assert, visit, route, browserContext }) => {
    const { user } = await administrator()
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.index'))
    await page.assertVisible('text=No curricula yet')
    await page.assertNotVisible(page.getByRole('link', { name: /import/i }))
    await page.assertNotVisible(page.getByRole('button', { name: /import/i }))

    const response = await page.goto('/curriculum/import')
    assert.equal(response?.status(), 404)
  })

  test('curriculum names are unique per organisation', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    await Curriculum.create({ organisationId: school.organisationId, name: 'Learn to Swim' })
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.index'))
    await page.getByRole('button', { name: 'New' }).first().click()
    await page.getByLabel('Curriculum name').fill('Learn to Swim')
    await page.getByRole('button', { name: 'Create curriculum' }).click()
    await page.assertVisible('text=A curriculum with this name already exists.')
    assert.equal(
      await Curriculum.query()
        .count('* as total')
        .first()
        .then((r) => Number(r?.$extras.total)),
      1
    )

    const { user: other, school: otherSchool } = await administrator()
    await browserContext.loginAs(other)
    const otherPage = await visit(route('curricula.index'))
    await otherPage.getByRole('button', { name: 'New' }).first().click()
    await otherPage.getByLabel('Curriculum name').fill('Learn to Swim')
    await otherPage.getByRole('button', { name: 'Create curriculum' }).click()
    await otherPage.assertVisible(otherPage.getByRole('heading', { name: 'Learn to Swim' }))
    const created = await Curriculum.query().where('organisationId', otherSchool.organisationId)
    assert.lengthOf(created, 1)
  })

  test('rename, describe and delete a curriculum', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const curriculum = await Curriculum.create({
      organisationId: school.organisationId,
      name: 'Learn to Swim',
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await page.getByRole('button', { name: 'Edit details' }).click()
    await page.getByLabel('Name').fill('Water Confidence')
    await page.getByLabel('Description').fill('From first splash to independent swimming.')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible('text=Curriculum saved.')
    await page.assertVisible(page.getByRole('heading', { name: 'Water Confidence' }))
    await page.assertVisible('text=From first splash to independent swimming.')

    await curriculum.refresh()
    assert.equal(curriculum.name, 'Water Confidence')
    assert.equal(curriculum.description, 'From first splash to independent swimming.')

    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Delete curriculum' }).click()
    await page.assertVisible('text=No curricula yet')
    assert.isNull(await Curriculum.find(curriculum.id))
  })

  test('another organisation cannot reach these curricula', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school } = await administrator()
    const curriculum = await Curriculum.create({
      organisationId: school.organisationId,
      name: 'Learn to Swim',
    })
    const { user: outsider } = await administrator()
    await browserContext.loginAs(outsider)

    const page = await visit(route('home'))
    const response = await page.goto(route('curricula.show', { id: curriculum.id }))
    assert.equal(response?.status(), 404)

    await page.goto(route('home'))
    const url = urlFor('curricula.update', { id: curriculum.id })
    assert.equal(await sendPageRequest(page, 'PUT', url, { name: 'Hijacked' }), 404)
    assert.equal(await sendPageRequest(page, 'DELETE', url), 404)

    await curriculum.refresh()
    assert.equal(curriculum.name, 'Learn to Swim')
  })

  test('curricula keep the order they were made in and can be moved', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    await browserContext.loginAs(user)

    // Made in teaching order, which is not A–Z.
    const page = await visit(route('curricula.index'))
    for (const name of ['Watersmart', 'Elementary']) {
      await page.getByRole('button', { name: 'New' }).first().click()
      await page.getByLabel('Curriculum name').fill(name)
      await page.getByRole('button', { name: 'Create curriculum' }).click()
      await page.assertVisible(page.getByRole('heading', { name }))
    }
    const [watersmart, elementary] = await Curriculum.query()
      .where('organisationId', school.organisationId)
      .orderBy('id')
    assert.deepEqual([watersmart.position, elementary.position], [1, 2])

    // The first curriculum is the one opened from the menu.
    await page.goto(route('curricula.index'))
    await page.assertVisible(page.getByRole('heading', { name: 'Watersmart' }))
    await page.assertVisible('text=Curriculum 1')
    await page.assertDisabled(page.getByRole('button', { name: 'Move earlier' }))

    await page.goto(route('curricula.show', { id: elementary.id }))
    await page.assertVisible('text=Curriculum 2')
    await page.assertDisabled(page.getByRole('button', { name: 'Move later' }))
    await page.getByRole('button', { name: 'Move earlier' }).click()
    await page.assertVisible('text=Curriculum 1')

    await watersmart.refresh()
    await elementary.refresh()
    assert.deepEqual([elementary.position, watersmart.position], [1, 2])

    // Deleting closes the gap.
    await page.goto(route('curricula.show', { id: elementary.id }))
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Delete curriculum' }).click()
    await page.assertVisible(page.getByRole('heading', { name: 'Watersmart' }))
    await watersmart.refresh()
    assert.equal(watersmart.position, 1)
  })
})
