import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'

const STORAGE_KEY = 'marlin.navbarCollapsed'

test.group('Collapsible navbar', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  async function signIn(browserContext: any) {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await browserContext.loginAs(manager)
  }

  test('the navbar collapses to icons and expands again', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    const navbar = page.locator('.app-navbar')
    const widthOf = async () => (await navbar.boundingBox())!.width

    assert.equal(await widthOf(), 260)
    const toggle = page.getByRole('button', { name: 'Collapse menu' })
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    await toggle.click()

    const expand = page.getByRole('button', { name: 'Expand menu' })
    assert.equal(await expand.getAttribute('aria-expanded'), 'false')
    await page.waitForFunction(
      "document.querySelector('.app-navbar').getBoundingClientRect().width === 72"
    )
    await page.assertNotVisible(navbar.getByText('Dashboard', { exact: true }))
    await page.assertVisible(navbar.getByRole('link', { name: 'Dashboard' }))

    await expand.click()
    await page.waitForFunction(
      "document.querySelector('.app-navbar').getBoundingClientRect().width === 260"
    )
    await page.assertVisible(navbar.getByText('Dashboard', { exact: true }))
  })

  test('collapsed links show their label on hover and still navigate', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    await page.getByRole('button', { name: 'Collapse menu' }).click()

    const link = page.locator('.app-navbar').getByRole('link', { name: 'Programs' })
    await link.hover()
    await page.assertVisible(page.getByRole('tooltip', { name: 'Programs' }))

    await link.click()
    await page.waitForURL('**/programs**')
    assert.include(page.url(), '/programs')
    await page.assertVisible(page.getByRole('button', { name: 'Expand menu' }))
  })

  test('the disabled Billing item has an accessible name and a tooltip in the rail', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    await page.getByRole('button', { name: 'Collapse menu' }).click()

    const billing = page.locator('.app-navbar [aria-label="Billing"]')
    assert.equal(await billing.count(), 1)
    await billing.hover({ force: true })
    await page.assertVisible(page.getByRole('tooltip', { name: 'Billing' }))
  })

  test('collapsed links show their label on keyboard focus', async ({
    visit,
    route,
    browserContext,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    await page.getByRole('button', { name: 'Collapse menu' }).click()

    // Keyboard modality, so the focus counts as focus-visible.
    await page.keyboard.press('Shift')
    await page.locator('.app-navbar').getByRole('link', { name: 'Programs' }).focus()
    await page.assertVisible(page.getByRole('tooltip', { name: 'Programs' }))
  })

  test('the collapsed state persists across pages and reloads', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    await page.getByRole('button', { name: 'Collapse menu' }).click()
    assert.equal(
      await page.evaluate((key) => (globalThis as any).localStorage.getItem(key), STORAGE_KEY),
      'true'
    )

    await page.reload()
    await page.assertVisible(page.getByRole('button', { name: 'Expand menu' }))
    assert.equal((await page.locator('.app-navbar').boundingBox())!.width, 72)

    await page.getByRole('button', { name: 'Expand menu' }).click()
    assert.equal(
      await page.evaluate((key) => (globalThis as any).localStorage.getItem(key), STORAGE_KEY),
      'false'
    )
    await page.reload()
    assert.equal((await page.locator('.app-navbar').boundingBox())!.width, 260)
  })

  test('selecting a sidebar link collapses the desktop menu', async ({
    visit,
    route,
    browserContext,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    await page.locator('.app-navbar').getByRole('link', { name: 'Classes', exact: true }).click()
    await page.assertPath(route('swimming_classes.index'))
    await page.assertVisible(page.getByRole('button', { name: 'Expand menu' }))
  })

  test('the mobile menu shows labels and closes after navigation', async ({
    visit,
    route,
    browserContext,
  }) => {
    await signIn(browserContext)
    const page = await visit(route('home'))
    await page.getByRole('button', { name: 'Collapse menu' }).click()
    await page.setViewportSize({ width: 600, height: 900 })

    await page.assertNotVisible(page.getByRole('button', { name: 'Expand menu' }))
    const dashboard = page.locator('.app-navbar').getByRole('link', { name: 'Dashboard' })
    // Closed, the navbar sits off-screen (translated out), not removed.
    const navbar = page.locator('.app-navbar')
    await page.waitForFunction(
      "document.querySelector('.app-navbar').getBoundingClientRect().right <= 0"
    )
    await page.locator('.mantine-Burger-root').click()
    await page.waitForFunction(
      "document.querySelector('.app-navbar').getBoundingClientRect().x >= 0"
    )
    await page.assertVisible(dashboard)
    // The mobile drawer keeps its labels even though the desktop rail is on.
    await page.assertVisible(page.locator('.app-navbar').getByText('Dashboard', { exact: true }))
    await navbar.getByRole('link', { name: 'Classes', exact: true }).click()
    await page.assertPath(route('swimming_classes.index'))
    await page.waitForFunction(
      "document.querySelector('.app-navbar').getBoundingClientRect().right <= 0"
    )
  })
})
