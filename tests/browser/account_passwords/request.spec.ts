import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import hash from '@adonisjs/core/services/hash'
import mail from '@adonisjs/mail/services/main'
import MagicLinkMail from '#mails/magic_link'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'

test.group('AccountPasswords request', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('Change password emails the member a link, and only that link opens the page', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    using fake = mail.fake()
    const email = 'teacher@example.com'
    const user = await UserFactory.apply('completed').merge({ email }).create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.TEACHER)
    await browserContext.loginAs(user)

    // Being signed in is not enough to change the password.
    const page = await visit(route('account_passwords.edit'))
    await page.assertPath(route('home'))
    await page.assertVisible('text=Use Change password in the menu to get an email link first.')

    await page.locator('.app-navbar').getByRole('button', { name: 'Change password' }).click()
    await page.assertVisible(`text=We emailed ${email} a link to change your password.`)
    fake.mails.assertQueued(
      MagicLinkMail,
      (m) => m.message.hasTo(email) && (m as unknown as { reset: boolean }).reset
    )

    // Follow the link from the email itself, so the test covers what members receive.
    const { verifyUrl } = (fake.mails.queued()[0].message.toJSON().views.html as any).data
    const emailedLink = new URL(verifyUrl)

    // The emailed link works while signed in and opens the change-password page.
    await page.goto(emailedLink.pathname + emailedLink.search)
    await page.assertPath(route('account_passwords.edit'))
    await page.getByLabel('New password').fill('new-secure-password')
    await page.getByLabel('Confirm password').fill('new-secure-password')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.assertPath(route('home'))

    await user.refresh()
    assert.isTrue(await hash.use().verify(user.password!, 'new-secure-password'))

    // One link allows one change: neither the page nor the link opens again.
    await page.goto(route('account_passwords.edit'))
    await page.assertPath(route('home'))
    await page.goto(emailedLink.pathname + emailedLink.search)
    await page.assertVisible('text=This password link has already been used. Request a new one.')
    await page.assertPath(route('home'))
  })
})
