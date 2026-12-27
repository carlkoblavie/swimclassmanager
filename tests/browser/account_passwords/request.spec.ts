import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import hash from '@adonisjs/core/services/hash'
import mail from '@adonisjs/mail/services/main'
import MagicLinkMail from '#mails/magic_link'
import { signedUrlFor } from '@adonisjs/core/services/url_builder'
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

    // The emailed link works while signed in and opens the change-password page.
    await page.goto(signedUrlFor('auth.verify', [], { qs: { email, reset: 1 } }))
    await page.assertPath(route('account_passwords.edit'))
    await page.getByLabel('New password').fill('new-secure-password')
    await page.getByLabel('Confirm password').fill('new-secure-password')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.assertPath(route('home'))

    await user.refresh()
    assert.isTrue(await hash.use().verify(user.password!, 'new-secure-password'))

    // One link allows one change.
    await page.goto(route('account_passwords.edit'))
    await page.assertPath(route('home'))
  })
})
