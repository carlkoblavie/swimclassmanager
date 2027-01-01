import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import mail from '@adonisjs/mail/services/main'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { InvoiceMail, ReceiptMail } from '#mails/billing'
import Plan from '#models/plan'
import Purchase from '#models/purchase'
import type School from '#models/school'
import CustomerPurchaseService from '#services/customer_purchase_service'
import SignupBillingService from '#services/signup_billing_service'
import {
  joinSchool,
  putLevelsOnSale,
  seedCurriculum,
  seedRoles,
  seedSwimYear,
} from '#tests/helpers'
import { PurchaseStatus } from '#values/purchase_status'
import { RoleName } from '#values/role'

function cedis(minor: number) {
  return `GHS ${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
}

async function register(school: School, planPublicId: string, contact: string, names: string[]) {
  const purchases = await app.container.make(CustomerPurchaseService)
  const email = `${contact.split(' ')[0].toLowerCase()}@example.com`
  const signup = await purchases.captureRegistration(school, {
    intent: 'registration',
    contactName: contact,
    contactEmail: email,
    contactPhone: '0244000111',
    whatsapp: '0244000111',
    learners: names.map((firstName) => ({
      planPublicId,
      firstName,
      lastName: contact.split(' ')[1],
      dateOfBirth: DateTime.fromISO('2017-03-04'),
      gender: 'Female' as const,
      nationality: 'Ghanaian',
      residentialLocation: 'Tema',
      medicalInfo: 'None',
    })),
  })
  const purchase = await Purchase.query().where('signupId', signup.id).firstOrFail()
  return { signup, purchase }
}

/** A school mid-cycle with two billed families, and a third family at another school. */
async function seedFinance() {
  const admin = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
  await joinSchool(admin, school, RoleName.ADMINISTRATOR)
  school.paymentInstructions = 'MTN MoMo 024 555 0000 (Swim School)'
  await school.save()
  const { level } = await seedCurriculum({ organisationId: school.organisationId })
  await putLevelsOnSale(school.organisationId)
  // The cycle started a month ago, so anything still owed is overdue.
  await seedSwimYear(school)
  const plan = await Plan.query().where('levelId', level.id).firstOrFail()

  const owusu = await register(school, plan.publicId, 'Efua Owusu', ['Kwesi', 'Abena'])
  const mensah = await register(school, plan.publicId, 'Kofi Mensah', ['Yaw'])

  const other = await SchoolFactory.merge({
    createdByUserId: admin.id,
    organisationId: school.organisationId,
  }).create()
  await seedSwimYear(other)
  await register(other, plan.publicId, 'Akua Other', ['Esi'])

  return { admin, school, owusu, mensah, level, plan }
}

test.group('Finance', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('an admin sees who owes what this cycle and emails an invoice', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    using fake = mail.fake()
    const { admin, school, owusu, mensah, level, plan } = await seedFinance()
    // Kofi has paid a third of his bill.
    const billing = await app.container.make(SignupBillingService)
    const yaw = mensah.signup.learners[0]
    const third = Math.round(mensah.purchase.totalAmount / 3)
    const enrollment = await yaw.related('enrollments').query().firstOrFail()
    await billing.recordPartPayment(school.id, mensah.signup.id, {
      intent: 'record_part_payment',
      learnerId: yaw.id,
      termId: enrollment.termId!,
      amount: third / 100,
    })
    await browserContext.loginAs(admin)

    const page = await visit(route('finance.index'))
    const billed = owusu.purchase.totalAmount + mensah.purchase.totalAmount
    await page.assertVisible(page.getByText(cedis(billed), { exact: true }).first())
    await page.assertVisible(page.getByText(cedis(third), { exact: true }).first())
    await page.assertVisible(page.getByText(cedis(billed - third), { exact: true }).first())
    await page.assertNotExists(page.getByText('Akua Other'))

    // Each family lists its learners under it, each with their plan.
    const efua = page.getByTestId('finance-family').filter({ hasText: 'Efua Owusu' })
    await page.assertVisible(efua.getByText('Not invoiced'))
    await page.assertVisible(efua.getByText('Kwesi Owusu'))
    await page.assertVisible(efua.getByText('Abena Owusu'))
    await page.assertVisible(efua.getByText(`${level.name} · ${plan.name}`).first())
    const kofi = page.getByTestId('finance-family').filter({ hasText: 'Kofi Mensah' })
    await page.assertVisible(kofi.getByText('Part paid'))
    // Searching by a learner's name finds their family.
    await page.getByLabel('Search families').fill('abena')
    await page.assertVisible(efua)
    await page.assertNotExists(kofi)
    await page.getByLabel('Search families').fill('')

    // The defaulters list: everyone who still owes, biggest balance first, with contacts.
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download defaulters' }).click()
    const file = await download
    const stream = await file.createReadStream()
    let text = ''
    for await (const chunk of stream) text += chunk
    const csv = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n')
    assert.equal(
      csv[0],
      'Family,Email,Phone,WhatsApp,Learners,Plans,Invoice,Invoice sent,Billed (GHS),Paid (GHS),Owes (GHS),Overdue'
    )
    assert.lengthOf(csv, 3)
    // Each learner's plan, as "name: level · plan", in the family's row.
    const planOf = `${level.name} · ${plan.name}`.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
    assert.match(
      csv[1],
      new RegExp(
        `^Efua Owusu,efua@example.com,0244000111,0244000111,"Kwesi Owusu, Abena Owusu",Kwesi Owusu: ${planOf}; Abena Owusu: ${planOf},INV-\\d+,Not sent,${(owusu.purchase.totalAmount / 100).toFixed(2)},0.00,${(owusu.purchase.totalAmount / 100).toFixed(2)},Yes$`
      )
    )
    assert.include(csv[2], `Kofi Mensah,kofi@example.com`)
    assert.include(
      csv[2],
      `,${(third / 100).toFixed(2)},${((mensah.purchase.totalAmount - third) / 100).toFixed(2)},Yes`
    )

    await efua.getByRole('button', { name: 'Email invoice to Efua Owusu' }).click()
    await page.assertVisible(page.getByText(/Invoice INV-\d+ emailed to efua@example.com/))
    await page.assertVisible(efua.getByText('Invoice sent', { exact: true }))

    const invoices = fake.mails.sent().filter((sent) => sent instanceof InvoiceMail)
    assert.lengthOf(invoices, 1)
    const invoice = invoices[0] as InvoiceMail
    await invoice.buildWithContents()
    assert.isTrue(invoice.message.hasTo('efua@example.com'))
    assert.isTrue(invoice.message.hasReplyTo(admin.email))
    invoice.message.assertTextIncludes('Kwesi Owusu')
    invoice.message.assertTextIncludes('Abena Owusu')
    invoice.message.assertTextIncludes(`Balance due: ${cedis(owusu.purchase.totalAmount)}`)
    invoice.message.assertTextIncludes('MTN MoMo 024 555 0000')
    // The cycle started a month ago, so the invoice is due straight away.
    invoice.message.assertTextIncludes(/Issued \d+ \w+ \d{4} · Due on receipt\n/)
    await owusu.purchase.refresh()
    assert.isNotNull(owusu.purchase.invoiceSentAt)
  })

  test('part payments that cover the bill make it paid, with a receipt each time', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    using fake = mail.fake()
    const { admin, mensah } = await seedFinance()
    await browserContext.loginAs(admin)
    const total = mensah.purchase.totalAmount
    const first = Math.round(total / 4)

    // From Finance, the family's row opens its sign-up.
    const page = await visit(route('finance.index'))
    await page.getByRole('link', { name: "Open Kofi Mensah's sign-up" }).click()
    const drawer = page.getByRole('dialog')
    await page.assertVisible(drawer.getByText('Kofi Mensah').first())

    for (const amount of [first, total - first]) {
      await drawer.getByRole('button', { name: 'Record part payment' }).click()
      const modal = page.getByRole('dialog', { name: 'Record part payment' })
      await modal.getByLabel('Amount received').fill((amount / 100).toFixed(2))
      await modal.getByRole('button', { name: 'Record payment' }).click()
      await page.assertVisible(
        page.getByText('Payment recorded. Receipt emailed to kofi@example.com.').last()
      )
    }

    const receipts = fake.mails.sent().filter((sent) => sent instanceof ReceiptMail)
    assert.lengthOf(receipts, 2)
    const [firstReceipt, lastReceipt] = receipts as ReceiptMail[]
    await firstReceipt.buildWithContents()
    firstReceipt.message.assertTextIncludes(`received ${cedis(first)}`)
    firstReceipt.message.assertTextIncludes(`Balance remaining: ${cedis(total - first)}`)
    await lastReceipt.buildWithContents()
    lastReceipt.message.assertTextIncludes('Balance remaining: GHS 0.00')
    lastReceipt.message.assertTextIncludes('fully paid')

    await mensah.purchase.refresh()
    assert.equal(mensah.purchase.status, PurchaseStatus.PAID)

    const finance = await visit(route('finance.index'))
    await finance.getByRole('radiogroup').getByText('Paid (1)').click()
    const row = finance.getByTestId('finance-family').filter({ hasText: 'Kofi Mensah' })
    await finance.assertVisible(row.getByText('Paid', { exact: true }))
  })

  test('administrators set how parents pay in Settings', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { admin, school } = await seedFinance()
    await browserContext.loginAs(admin)

    const page = await visit(route('swim_years.index'))
    const form = page.locator('form', { has: page.getByLabel('How parents pay') })
    await form.getByLabel('How parents pay').fill('Vodafone Cash 020 111 2222')
    await form.getByRole('button', { name: 'Save' }).click()
    await page.assertVisible(page.getByText('Saved how parents pay.'))
    await school.refresh()
    assert.equal(school.paymentInstructions, 'Vodafone Cash 020 111 2222')
  })

  test('only administrators see Finance', async ({ assert, visit, route, browserContext }) => {
    const { school } = await seedFinance()
    const coach = await UserFactory.apply('completed').create()
    await joinSchool(coach, school, RoleName.HEAD_COACH)
    await browserContext.loginAs(coach)

    const page = await visit(route('home'))
    await page.assertVisible(page.getByRole('link', { name: 'Dashboard' }))
    await page.assertNotExists(page.getByRole('link', { name: 'Finance', exact: true }))
    const response = await page.goto(route('finance.index'))
    assert.equal(response?.status(), 403)
    // Head coaches manage Settings, but how parents pay belongs to Finance.
    await page.goto(route('swim_years.index'))
    await page.assertVisible(page.getByRole('heading', { name: 'School settings' }))
    await page.assertNotExists(page.getByText('How parents pay'))
  })
})
