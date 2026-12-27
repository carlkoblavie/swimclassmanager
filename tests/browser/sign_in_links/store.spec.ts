import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import mail from '@adonisjs/mail/services/main'
import MagicLinkMail from '#mails/magic_link'
import { UserFactory } from '#database/factories/user_factory'

test.group('SignInLinks store', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('sends a sign-in link and shows the neutral message for "{email}"')
    .with([
      { email: 'new@example.com', existing: false },
      { email: 'existing@example.com', existing: true },
    ])
    .run(async ({ visit, route }, row) => {
      using fake = mail.fake()

      if (row.existing) {
        await UserFactory.merge({ email: row.email }).create()
      }

      const page = await visit(route('sign_in_links.create'))
      await page.getByLabel('Email').fill(row.email)
      await page.getByRole('button', { name: 'Send sign-in link' }).click()

      fake.mails.assertQueued(MagicLinkMail, (m) => m.message.hasTo(row.email))
      await page.assertVisible('text=Check your email for a sign-in link.')
      await page.assertPath(route('sign_in_links.create'))
    })

  test('rejects a malformed email and sends no mail', async ({ visit, route }) => {
    using fake = mail.fake()

    const page = await visit(route('sign_in_links.create'))
    await page.getByLabel('Email').fill('foo@bar')
    await page.getByRole('button', { name: 'Send sign-in link' }).click()

    await page.assertPath(route('sign_in_links.create'))
    await page.assertVisible('text=The email field must be a valid email address')
    fake.mails.assertNoneQueued()
  })

  test('Forgot password emails a link that opens the change-password page', async ({
    visit,
    route,
  }) => {
    using fake = mail.fake()
    const email = 'teacher@example.com'
    await UserFactory.apply('completed').merge({ email }).create()

    const page = await visit(route('sign_in_links.create'))
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await page.assertVisible('text=Enter your email above, then tap Forgot password again.')
    fake.mails.assertNoneQueued()

    await page.getByLabel('Email').fill(email)
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await page.assertVisible('text=Check your email for a link to set a new password.')
    fake.mails.assertQueued(
      MagicLinkMail,
      (m) => m.message.hasTo(email) && (m as unknown as { reset: boolean }).reset
    )

    // Follow the link from the email itself, so the test covers what members receive.
    const { verifyUrl } = (fake.mails.queued()[0].message.toJSON().views.html as any).data
    const emailedLink = new URL(verifyUrl)

    // The reset link signs in and opens the change-password page, not the dashboard.
    await page.goto(emailedLink.pathname + emailedLink.search)
    await page.assertPath(route('account_passwords.edit'))
  })
})
