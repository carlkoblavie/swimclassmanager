import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import mail from '@adonisjs/mail/services/main'
import { UserFactory } from '#database/factories/user_factory'
import { ReceiptMail } from '#mails/billing'
import { SchoolFactory } from '#database/factories/school_factory'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import Plan from '#models/plan'
import Purchase from '#models/purchase'
import PurchaseItem from '#models/purchase_item'
import ClassLesson from '#models/class_lesson'
import Signup from '#models/signup'
import app from '@adonisjs/core/services/app'
import database from '@adonisjs/lucid/services/db'
import CustomerPurchaseService from '#services/customer_purchase_service'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import TermPayment from '#models/term_payment'
import SwimYear from '#models/swim_year'
import FinanceService from '#services/finance_service'
import SignupBillingService from '#services/signup_billing_service'
import {
  joinSchool,
  putLevelsOnSale,
  seedCurriculum,
  seedRoles,
  seedSwimYear,
  sendPageRequest,
} from '#tests/helpers'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { EnrollmentStatus } from '#values/enrollment_status'
import { PaymentStatus } from '#values/payment_status'
import { PurchaseStatus } from '#values/purchase_status'
import { RoleName } from '#values/role'

test.group('Sign-ups index', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('an admin tracks manual invoice and paid status', async ({
    assert,
    visit,
    route,
    browserContext,
    db,
  }) => {
    using fake = mail.fake()
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    const { swimYear, term } = await seedSwimYear(school)
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Adjoa Mensah',
      contactEmail: 'adjoa@example.com',
      contactPhone: '+233 20 000 1111',
      whatsapp: '+233 20 000 1111',
      message: 'Please place both children together.',
    })
    const learner = await signup.related('learners').create({
      firstName: 'Ama',
      lastName: 'Mensah',
      dateOfBirth: DateTime.fromISO('2017-06-11'),
      gender: 'Female',
      nationality: 'Ghanaian',
      residentialLocation: 'Cantonments, Accra',
      medicalInfo: 'None',
      swimmingExperience: 'Can float briefly.',
    })
    const enrollment = await Enrollment.create({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      learnerId: learner.id,
      status: EnrollmentStatus.PENDING,
      price: level.defaultFee,
      currency: 'GHS',
      reservedUntil: DateTime.now().plus({ minutes: 30 }),
    })
    await TermPayment.create({
      enrollmentId: enrollment.id,
      termId: term.id,
      amount: level.defaultFee,
      currency: 'GHS',
      status: PaymentStatus.PENDING,
    })
    const purchase = await Purchase.create({
      schoolId: school.id,
      signupId: signup.id,
      swimYearId: swimYear.id,
      status: PurchaseStatus.PENDING,
      totalAmount: level.defaultFee,
      currency: 'GHS',
    })
    await PurchaseItem.create({
      purchaseId: purchase.id,
      enrollmentId: enrollment.id,
      learnerId: learner.id,
      levelId: level.id,
      levelPublicId: level.publicId!,
      levelName: level.name,
      amount: level.defaultFee,
      currency: 'GHS',
    })
    await browserContext.loginAs(user)

    const page = await visit(route('signups.index'))
    await page.assertVisible(page.getByRole('heading', { name: 'Sign-ups' }))
    await page.assertVisible('text=Ama Mensah')
    await page.assertVisible('text=Adjoa Mensah')
    await page.assertVisible(page.getByText('Invoice pending').first())

    await page.getByText('Ama Mensah').first().click()
    await page.assertVisible(page.getByRole('button', { name: 'Record part payment' }))
    await page.getByRole('button', { name: 'Record part payment' }).click()
    await page.getByLabel('Amount received').fill('1')
    await page.getByRole('button', { name: 'Record payment' }).click()
    await page.assertVisible(
      page.getByText('Payment recorded. Receipt emailed to adjoa@example.com.')
    )
    assert.lengthOf(
      fake.mails.sent().filter((sent) => sent instanceof ReceiptMail),
      1
    )
    await db.assertHas('term_payments', {
      enrollment_id: enrollment.id,
      amount_paid: 100,
      status: PaymentStatus.PARTIAL,
    })

    // The drawer stays open after a payment, so the next action is right there.
    await page.getByRole('button', { name: 'Mark invoice sent', exact: true }).click()
    await page.assertVisible('text=Invoice marked as sent.')
    await db.assertHas('purchases', {
      id: purchase.id,
      status: PurchaseStatus.PENDING,
    })
    await purchase.refresh()
    if (!purchase.invoiceSentAt) {
      throw new Error('Expected invoice sent timestamp to be saved')
    }

    await page.getByRole('button', { name: 'Mark as paid' }).click()
    await page.assertVisible('text=Sign-up marked as paid.')
    await db.assertHas('purchases', {
      id: purchase.id,
      status: PurchaseStatus.PAID,
    })
    await db.assertHas('term_payments', {
      enrollment_id: enrollment.id,
      status: PaymentStatus.SUCCESS,
      provider: 'manual',
    })
  })

  test("a sign-up shows the plan beside the level for its enrolment's current cycle", async ({
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({
      organisationId: school.organisationId,
      level: 'Watersmart',
    })
    const { swimYear, term } = await seedSwimYear(school)
    const plan = await Plan.create({
      organisationId: school.organisationId,
      levelId: level.id,
      name: 'Half',
      description: null,
      lessonsPerCycle: 20,
      defaultFee: 340_000,
      position: 1,
      isActive: true,
    })
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Kwame Owusu',
      contactEmail: 'kwame@example.com',
      contactPhone: '+233 20 000 3333',
      whatsapp: '+233 20 000 3333',
    })
    const purchase = await Purchase.create({
      schoolId: school.id,
      signupId: signup.id,
      swimYearId: swimYear.id,
      status: PurchaseStatus.PENDING,
      totalAmount: 340_000,
      currency: 'GHS',
    })

    // Kojo's enrolment has an enrollment_plans row for Watersmart · Half,
    // for his enrolment's own term.
    const kojo = await signup.related('learners').create({
      firstName: 'Kojo',
      lastName: 'Owusu',
      dateOfBirth: DateTime.fromISO('2016-04-02'),
      gender: 'Male',
      nationality: 'Ghanaian',
      residentialLocation: 'East Legon, Accra',
      medicalInfo: 'None',
      swimmingExperience: 'None',
    })
    const kojoEnrollment = await Enrollment.create({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      learnerId: kojo.id,
      status: EnrollmentStatus.PENDING,
      price: 340_000,
      currency: 'GHS',
      reservedUntil: DateTime.now().plus({ minutes: 30 }),
    })
    await EnrollmentPlan.create({
      enrollmentId: kojoEnrollment.id,
      termId: term.id,
      planId: plan.id,
      price: 340_000,
      currency: 'GHS',
      lessonsAllowed: 20,
    })
    await PurchaseItem.create({
      purchaseId: purchase.id,
      enrollmentId: kojoEnrollment.id,
      learnerId: kojo.id,
      levelId: level.id,
      levelPublicId: level.publicId!,
      levelName: level.name,
      amount: 340_000,
      currency: 'GHS',
    })

    // Yaa's enrolment has no enrollment_plans row, so only the level shows.
    const yaa = await signup.related('learners').create({
      firstName: 'Yaa',
      lastName: 'Owusu',
      dateOfBirth: DateTime.fromISO('2018-04-02'),
      gender: 'Female',
      nationality: 'Ghanaian',
      residentialLocation: 'East Legon, Accra',
      medicalInfo: 'None',
      swimmingExperience: 'None',
    })
    const yaaEnrollment = await Enrollment.create({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      learnerId: yaa.id,
      status: EnrollmentStatus.PENDING,
      price: level.defaultFee,
      currency: 'GHS',
      reservedUntil: DateTime.now().plus({ minutes: 30 }),
    })
    await PurchaseItem.create({
      purchaseId: purchase.id,
      enrollmentId: yaaEnrollment.id,
      learnerId: yaa.id,
      levelId: level.id,
      levelPublicId: level.publicId!,
      levelName: level.name,
      amount: level.defaultFee,
      currency: 'GHS',
    })

    await browserContext.loginAs(user)

    const page = await visit(route('signups.index'))
    await page.getByText('Kwame Owusu').first().click()

    const kojoCard = page.getByTestId('signup-learner-card').filter({ hasText: 'Kojo' })
    await page.assertVisible(kojoCard.getByText('Watersmart'))
    await page.assertVisible(kojoCard.getByText('Half'))
    await page.assertVisible(kojoCard.getByText('GHS 3,400.00'))

    const yaaCard = page.getByTestId('signup-learner-card').filter({ hasText: 'Yaa' })
    await page.assertVisible(yaaCard.getByText('Watersmart'))
    await page.assertNotExists(yaaCard.getByText('Half'))
  })

  test('an admin closes and reopens an enquiry without an invoice', async ({
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Tryout Parent',
      contactEmail: 'tryout@example.com',
      contactPhone: '+233 20 000 2222',
      whatsapp: '+233 20 000 2222',
      message: 'Tryout request for African Sharks.',
    })
    await browserContext.loginAs(user)

    const page = await visit(route('signups.index'))
    await page.assertVisible(page.getByText('Tryout Parent').first())
    await page.assertVisible(page.getByText('Open').first())
    await page.assertVisible(page.getByText('Applicant').first())

    await page.getByText('Tryout Parent').first().click()
    await page.assertVisible('text=Contact details')
    await page.assertNotExists('text=No programme selected')
    await page.assertNotExists('text=Learner details')
    await page.getByRole('button', { name: 'Close enquiry' }).click()
    await page.assertVisible('text=Enquiry closed.')
    await signup.refresh()
    if (!signup.closedAt) {
      throw new Error('Expected enquiry closed timestamp to be saved')
    }

    await page.getByRole('button', { name: 'Reopen enquiry' }).click()
    await page.assertVisible('text=Enquiry reopened.')
    await signup.refresh()
    if (signup.closedAt) {
      throw new Error('Expected enquiry closed timestamp to be cleared')
    }
  })

  test('an admin corrects placeholder learner and contact details', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'TBC (Amuzu family)',
      contactEmail: 'tbc.amuzu@example.com',
      contactPhone: 'TBC',
      whatsapp: 'TBC',
    })
    // Uploads without a real date of birth use 1 Jan 1900.
    const learner = await signup.related('learners').create({
      firstName: 'Dede',
      lastName: 'Amuzu',
      dateOfBirth: DateTime.fromISO('1900-01-01'),
      gender: 'Male',
      nationality: 'TBC',
      residentialLocation: 'TBC',
      medicalInfo: 'TBC',
    })
    await browserContext.loginAs(user)

    const page = await visit(route('signups.index'))
    await page.getByText('Dede Amuzu').first().click()
    await page.assertVisible(page.getByText('Age unknown · Male').last())

    // A blank date of birth keeps the placeholder while other fields change.
    await page.getByRole('button', { name: 'More actions for Dede Amuzu' }).click()
    await page.getByRole('menuitem', { name: 'Edit Dede' }).click()
    await page.getByLabel('Gender').selectOption('Female')
    await page.getByLabel('Medical information').fill('None')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.assertVisible(page.getByText("Saved Dede Amuzu's details."))
    await learner.refresh()
    assert.equal(learner.dateOfBirth.toISODate(), '1900-01-01')
    assert.equal(learner.gender, 'Female')
    assert.equal(learner.medicalInfo, 'None')

    const birthDate = DateTime.now().minus({ years: 7, days: 10 }).toISODate()!
    await page.getByRole('button', { name: 'More actions for Dede Amuzu' }).click()
    await page.getByRole('menuitem', { name: 'Edit Dede' }).click()
    await page.getByLabel('Date of birth').fill(birthDate)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.assertVisible(page.getByText('Age 7 · Female').last())
    await learner.refresh()
    assert.equal(learner.dateOfBirth.toISODate(), birthDate)

    await page.getByRole('button', { name: /^More actions for .*'s contact$/ }).click()
    await page.getByRole('menuitem', { name: 'Edit contact details' }).click()
    await page.locator('input[name=contactName]').fill('Akosua Amuzu')
    await page.locator('input[name=contactEmail]').fill('akosua@example.com')
    await page.locator('input[name=contactPhone]').fill('0244123456')
    await page.locator('input[name=whatsapp]').fill('0244123456')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.assertVisible(page.getByText('Saved the contact details.'))
    await signup.refresh()
    assert.equal(signup.contactName, 'Akosua Amuzu')
    assert.equal(signup.contactEmail, 'akosua@example.com')
    assert.equal(signup.whatsapp, '0244123456')

    // Another school's learner can't be edited from here.
    const other = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    const otherSignup = await Signup.create({
      schoolId: other.id,
      contactName: 'Other',
      contactEmail: 'other@example.com',
      contactPhone: '1',
      whatsapp: '1',
    })
    const otherLearner = await otherSignup.related('learners').create({
      firstName: 'Kofi',
      lastName: 'Other',
      dateOfBirth: DateTime.fromISO('2016-01-01'),
      gender: 'Male',
      nationality: 'Ghanaian',
      residentialLocation: 'Accra',
      medicalInfo: 'None',
    })
    const status = await sendPageRequest(
      page,
      'PATCH',
      urlFor('learners.update', { id: otherLearner.id }),
      {
        firstName: 'Changed',
        lastName: 'Other',
        gender: 'Male',
        nationality: 'Ghanaian',
        residentialLocation: 'Accra',
        medicalInfo: 'None',
      }
    )
    assert.equal(status, 404)
    await otherLearner.refresh()
    assert.equal(otherLearner.firstName, 'Kofi')
  })

  test('an admin signs up a family the way the website does', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    await browserContext.loginAs(user)

    const page = await visit(route('signups.index'))
    await page.getByRole('button', { name: 'Sign up learner' }).click()
    await page.locator('input[name=contactName]').fill('Efua Owusu')
    await page.locator('input[name=contactEmail]').fill('efua@example.com')
    await page.locator('input[name=contactPhone]').fill('0244000111')
    await page.locator('input[name=whatsapp]').fill('0244000111')

    // The second learner's card is added, then the first is removed: what's
    // left must still submit as the only learner, with what was typed into it.
    await page.getByRole('button', { name: 'Add another learner' }).click()
    const fill = async (n: number, first: string, born: string) => {
      await page.locator(`select[name="learners[${n}][planPublicId]"]`).selectOption(plan.publicId)
      await page.locator(`input[name="learners[${n}][firstName]"]`).fill(first)
      await page.locator(`input[name="learners[${n}][lastName]"]`).fill('Owusu')
      await page.locator(`input[name="learners[${n}][dateOfBirth]"]`).fill(born)
      await page.locator(`input[name="learners[${n}][residentialLocation]"]`).fill('Tema')
      await page.locator(`input[name="learners[${n}][medicalInfo]"]`).fill('None')
    }
    await fill(0, 'Kwesi', '2017-03-04')
    await fill(1, 'Abena', '2019-05-06')
    await page.getByRole('button', { name: 'Add another learner' }).click()
    await fill(2, 'Yaw', '2020-07-08')
    await page.getByRole('button', { name: 'Remove' }).first().click()
    await page.getByRole('button', { name: 'Sign up', exact: true }).click()
    await page.assertVisible(page.getByText('Signed up 2 learners.'))

    const signup = await Signup.query()
      .where('schoolId', school.id)
      .preload('learners')
      .firstOrFail()
    assert.equal(signup.contactName, 'Efua Owusu')
    assert.deepEqual(signup.learners.map((learner) => learner.firstName).sort(), ['Abena', 'Yaw'])
    assert.equal(
      signup.learners.find((l) => l.firstName === 'Abena')!.dateOfBirth.toISODate(),
      '2019-05-06'
    )

    // Same records as a website registration: a pending manual-invoice
    // purchase with a pending enrolment on the plan's level per learner.
    const purchase = await Purchase.query()
      .where('signupId', signup.id)
      .preload('items')
      .firstOrFail()
    assert.equal(purchase.status, PurchaseStatus.PENDING)
    assert.lengthOf(purchase.items, 2)
    assert.equal(purchase.totalAmount, purchase.items[0].amount * 2)
    const enrollments = await Enrollment.query().whereIn(
      'learnerId',
      signup.learners.map((learner) => learner.id)
    )
    assert.lengthOf(enrollments, 2)
    assert.isTrue(
      enrollments.every((e) => e.status === EnrollmentStatus.PENDING && e.levelId === level.id)
    )
    await page.assertVisible(page.getByText('Yaw Owusu').first())
  })

  test('an admin puts imported learners on a plan, which bills them on one invoice', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    const { term } = await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    // Like an imported family: learners on the sign-up, but no plan or invoice.
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Akua Boateng',
      contactEmail: 'akua@example.com',
      contactPhone: '0244000222',
      whatsapp: '0244000222',
    })
    const learner = (firstName: string) =>
      signup.related('learners').create({
        firstName,
        lastName: 'Boateng',
        dateOfBirth: DateTime.fromISO('2018-02-03'),
        gender: 'Female',
        nationality: 'Ghanaian',
        residentialLocation: 'Accra',
        medicalInfo: 'None',
      })
    const efua = await learner('Efua')
    const esi = await learner('Esi')
    await browserContext.loginAs(user)

    const page = await visit(`${route('signups.index')}?signup=${signup.id}`)
    const card = page.getByTestId('add-plan-card')
    // Only Efua gets a plan; Esi is left on "No plan" and stays unbilled.
    await card.getByLabel('Efua Boateng').selectOption(plan.publicId)
    await card.getByRole('button', { name: 'Add to invoice' }).click()
    await page.assertVisible(page.getByText('Added 1 learner to the invoice.'))

    const purchase = await Purchase.query()
      .where('signupId', signup.id)
      .preload('items')
      .firstOrFail()
    assert.equal(purchase.status, PurchaseStatus.PENDING)
    assert.deepEqual(
      purchase.items.map((item) => item.learnerId),
      [efua.id]
    )
    const payment = await TermPayment.query()
      .whereHas('enrollment', (enrollments) => enrollments.where('learnerId', efua.id))
      .firstOrFail()
    assert.equal(payment.termId, term.id)
    assert.equal(payment.amount, purchase.totalAmount)
    assert.isNull(await Enrollment.findBy('learnerId', esi.id))

    // Efua now has a plan, so only Esi is offered; her plan joins the same unsent invoice.
    await page.assertNotExists(card.getByLabel('Efua Boateng'))
    await card.getByLabel('Esi Boateng').selectOption(plan.publicId)
    await card.getByRole('button', { name: 'Add to invoice' }).click()
    await page.assertVisible(page.getByText('Added 1 learner to the invoice.'))
    await page.assertNotExists(page.getByTestId('add-plan-card'))

    const purchases = await Purchase.query().where('signupId', signup.id).preload('items')
    assert.lengthOf(purchases, 1)
    assert.lengthOf(purchases[0].items, 2)
    assert.equal(purchases[0].totalAmount, payment.amount * 2)
  })

  test('an admin withdraws a learner from the Enrolment page, and they leave the list', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Akua Boateng',
      contactEmail: 'akua@example.com',
      contactPhone: '0244000222',
      whatsapp: '0244000222',
    })
    const learner = (firstName: string) =>
      signup.related('learners').create({
        firstName,
        lastName: 'Boateng',
        dateOfBirth: DateTime.fromISO('2018-02-03'),
        gender: 'Female',
        nationality: 'Ghanaian',
        residentialLocation: 'Accra',
        medicalInfo: 'None',
      })
    const efua = await learner('Efua')
    const esi = await learner('Esi')
    const purchases = await app.container.make(CustomerPurchaseService)
    await purchases.addPlans(school, signup.id, [
      { learnerId: efua.id, planPublicId: plan.publicId },
      { learnerId: esi.id, planPublicId: plan.publicId },
    ])
    await browserContext.loginAs(user)

    const page = await visit(route('enrolment.index'))
    await page.getByRole('button', { name: 'More actions for Efua Boateng' }).click()
    await page.getByRole('menuitem', { name: 'Withdraw learner' }).click()
    await page.getByLabel('Reason (optional)').fill('Moved to Kumasi')
    await page.getByRole('button', { name: 'Withdraw', exact: true }).click()
    await page.assertVisible(page.getByText('Offboarded Efua Boateng.'))
    await page.assertVisible(page.getByRole('link', { name: 'Esi Boateng' }))
    await page.assertNotVisible(page.getByRole('link', { name: 'Efua Boateng' }))

    await efua.refresh()
    assert.equal(efua.offboardReason, 'Moved to Kumasi')
  })

  test('an admin offboards a learner who is leaving, keeping their history', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    using fake = mail.fake()
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    const { term } = await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Akua Boateng',
      contactEmail: 'akua@example.com',
      contactPhone: '0244000222',
      whatsapp: '0244000222',
    })
    const learner = (firstName: string) =>
      signup.related('learners').create({
        firstName,
        lastName: 'Boateng',
        dateOfBirth: DateTime.fromISO('2018-02-03'),
        gender: 'Female',
        nationality: 'Ghanaian',
        residentialLocation: 'Accra',
        medicalInfo: 'None',
      })
    const efua = await learner('Efua')
    const esi = await learner('Esi')
    const purchases = await app.container.make(CustomerPurchaseService)
    await purchases.addPlans(school, signup.id, [
      { learnerId: efua.id, planPublicId: plan.publicId },
      { learnerId: esi.id, planPublicId: plan.publicId },
    ])
    const efuaEnrollment = await Enrollment.findByOrFail('learnerId', efua.id)
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
    }).create()
    const today = DateTime.now().startOf('day')
    const yesterday = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      termId: term.id,
      date: today.minus({ days: 1 }),
    })
    const tomorrow = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      termId: term.id,
      date: today.plus({ days: 1 }),
    })
    await efuaEnrollment.related('lessons').attach([yesterday.id, tomorrow.id])
    const efuaCharge = await TermPayment.findByOrFail('enrollmentId', efuaEnrollment.id)
    const fee = efuaCharge.amount
    await browserContext.loginAs(user)

    const page = await visit(`${route('signups.index')}?signup=${signup.id}`)
    await page.getByRole('button', { name: 'More actions for Efua Boateng' }).click()
    await page.getByRole('menuitem', { name: 'Offboard Efua' }).click()
    // Nothing is paid yet, so the dialog says what Efua owes stays owed.
    await page.assertVisible(page.getByText('This stays owed', { exact: false }))
    await page.getByLabel('Reason (optional)').fill('Moved to Kumasi')
    await page.getByRole('button', { name: 'Offboard', exact: true }).click()
    await page.assertVisible(page.getByText('Offboarded Efua Boateng.'))
    await page.assertVisible(page.getByText('Moved to Kumasi'))

    await efua.refresh()
    assert.isNotNull(efua.offboardedAt)
    await efuaEnrollment.refresh()
    assert.equal(efuaEnrollment.status, EnrollmentStatus.WITHDRAWN)
    // Yesterday's lesson stays in her history; tomorrow's booking is gone.
    const booked: { class_lesson_id: number }[] = await database
      .from('enrollment_lessons')
      .where('enrollment_id', efuaEnrollment.id)
      .select('class_lesson_id')
    assert.deepEqual(
      booked.map((row) => row.class_lesson_id),
      [yesterday.id]
    )
    // Efua still owes: the invoice keeps both lines. Finance shows Esi as usual and Efua only
    // under Withdrawn.
    const purchase = await Purchase.findByOrFail('signupId', signup.id)
    assert.equal(purchase.status, PurchaseStatus.PENDING)
    assert.equal(purchase.totalAmount, fee * 2)
    const finance = await app.container.make(FinanceService)
    const summary = await finance.cycleSummary(school.id, term)
    assert.deepEqual(
      summary.families.flatMap((family) => family.learners),
      ['Esi Boateng']
    )
    assert.deepEqual(
      summary.withdrawn.families.flatMap((family) => family.learners),
      ['Efua Boateng']
    )
    assert.equal(summary.withdrawn.totals.balance, fee)
    // Paying the invoice settles what Efua owed too, and she stays withdrawn.
    await page.getByRole('button', { name: 'Mark as paid' }).click()
    await page.assertVisible(page.getByText('Sign-up marked as paid.', { exact: false }))
    await efuaEnrollment.refresh()
    assert.equal(efuaEnrollment.status, EnrollmentStatus.WITHDRAWN)
    const efuaPayment = await TermPayment.findByOrFail('enrollmentId', efuaEnrollment.id)
    assert.equal(efuaPayment.amountPaid, fee)
    const settled = await finance.cycleSummary(school.id, term)
    assert.lengthOf(settled.withdrawn.families, 0)
    assert.lengthOf(
      fake.mails.sent().filter((sent) => sent instanceof ReceiptMail),
      1
    )

    // Once Esi leaves too, nobody is staying and the sign-up is closed.
    await page.getByRole('button', { name: 'More actions for Esi Boateng' }).click()
    await page.getByRole('menuitem', { name: 'Offboard Esi' }).click()
    await page.getByRole('button', { name: 'Offboard', exact: true }).click()
    await page.assertVisible(page.getByText('Offboarded Esi Boateng.'))
    await signup.refresh()
    assert.isNotNull(signup.closedAt)
    // Learners who left can still be edited, but not offboarded again.
    await page.getByRole('button', { name: 'More actions for Esi Boateng' }).click()
    await page.assertVisible(page.getByRole('menuitem', { name: 'Edit Esi' }))
    await page.assertNotExists(page.getByRole('menuitem', { name: /^Offboard/ }))
  })

  test('an admin withdraws a sign-up, then undoes one learner; a head coach can do neither', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const headCoach = await UserFactory.apply('completed').create()
    await joinSchool(headCoach, school, RoleName.HEAD_COACH)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    const { term } = await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Akua Boateng',
      contactEmail: 'akua@example.com',
      contactPhone: '0244000222',
      whatsapp: '0244000222',
    })
    const learner = (firstName: string) =>
      signup.related('learners').create({
        firstName,
        lastName: 'Boateng',
        dateOfBirth: DateTime.fromISO('2018-02-03'),
        gender: 'Female',
        nationality: 'Ghanaian',
        residentialLocation: 'Accra',
        medicalInfo: 'None',
      })
    const efua = await learner('Efua')
    const esi = await learner('Esi')
    const purchases = await app.container.make(CustomerPurchaseService)
    await purchases.addPlans(school, signup.id, [
      { learnerId: efua.id, planPublicId: plan.publicId },
      { learnerId: esi.id, planPublicId: plan.publicId },
    ])
    const efuaEnrollment = await Enrollment.findByOrFail('learnerId', efua.id)
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
    }).create()
    const tomorrow = await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      termId: term.id,
      date: DateTime.now().startOf('day').plus({ days: 1 }),
    })
    await efuaEnrollment.related('lessons').attach([tomorrow.id])
    const before = await Purchase.findByOrFail('signupId', signup.id)
    await browserContext.loginAs(admin)

    const page = await visit(`${route('signups.index')}?signup=${signup.id}`)
    await page.getByRole('button', { name: 'More actions', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Withdraw sign-up' }).click()
    await page.getByLabel('Reason (optional)').fill('Family moved abroad')
    await page.getByRole('button', { name: 'Withdraw sign-up' }).click()
    await page.assertVisible(page.getByText('Withdrew the sign-up and offboarded 2 learners.'))
    await signup.refresh()
    assert.isNotNull(signup.closedAt)
    // What they owe stays on the invoice.
    const withdrawn = await Purchase.findByOrFail('signupId', signup.id)
    assert.equal(withdrawn.status, PurchaseStatus.PENDING)
    assert.equal(withdrawn.totalAmount, before.totalAmount)

    // Efua was withdrawn by mistake: undo brings back her enrolment, her lesson tomorrow,
    // and reopens the sign-up. Esi stays offboarded and still owes.
    await page.getByRole('button', { name: 'More actions for Efua Boateng' }).click()
    await page.getByRole('menuitem', { name: 'Undo offboarding' }).click()
    await page.getByRole('button', { name: 'Bring back' }).click()
    await page.assertVisible(page.getByText('Efua Boateng is back.'))
    await efuaEnrollment.refresh()
    assert.equal(efuaEnrollment.status, EnrollmentStatus.PENDING)
    const rebooked = await efuaEnrollment.related('lessons').query()
    assert.deepEqual(
      rebooked.map((lesson) => lesson.id),
      [tomorrow.id]
    )
    const restored = await Purchase.findByOrFail('signupId', signup.id)
    assert.equal(restored.status, PurchaseStatus.PENDING)
    assert.equal(restored.totalAmount, before.totalAmount)
    await signup.refresh()
    assert.isNull(signup.closedAt)
    await efua.refresh()
    assert.isNull(efua.offboardedAt)
    await esi.refresh()
    assert.isNotNull(esi.offboardedAt)

    // A head coach sees the sign-up but can't offboard, undo or withdraw.
    await browserContext.clearCookies()
    await browserContext.loginAs(headCoach)
    const coachPage = await visit(`${route('signups.index')}?signup=${signup.id}`)
    await coachPage.assertVisible(coachPage.getByText('Left', { exact: false }).first())
    await coachPage.assertNotExists(
      coachPage.getByRole('button', { name: /Offboard|Undo offboarding/ })
    )
    await coachPage.assertNotExists(
      coachPage.getByRole('button', { name: 'More actions', exact: true })
    )
    const status = await sendPageRequest(
      coachPage,
      'DELETE',
      urlFor('learners.undo_offboard', { id: esi.id })
    )
    assert.notEqual(status, 200)
    await esi.refresh()
    assert.isNotNull(esi.offboardedAt)
  })

  test('a returning learner renews for the next cycle on its own invoice, beside a new learner', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    using fake = mail.fake()
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    // Cycle One has ended; Cycle Two is running, so it's the cycle plans are bought for.
    const today = DateTime.now().startOf('day')
    const swimYear = await SwimYear.create({
      schoolId: school.id,
      name: 'Renewal year',
      startsOn: today.minus({ months: 3 }),
      endsOn: today.plus({ months: 9 }),
    })
    const cycleOne = await swimYear.related('terms').create({
      name: 'Cycle One',
      position: 1,
      startsOn: today.minus({ months: 3 }),
      endsOn: today.minus({ months: 1 }),
    })
    const cycleTwo = await swimYear.related('terms').create({
      name: 'Cycle Two',
      position: 2,
      startsOn: today.minus({ days: 7 }),
      endsOn: today.plus({ months: 2 }),
    })
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Efua Owusu',
      contactEmail: 'efua@example.com',
      contactPhone: '0244000111',
      whatsapp: '0244000111',
    })
    const learner = (firstName: string) =>
      signup.related('learners').create({
        firstName,
        lastName: 'Owusu',
        dateOfBirth: DateTime.fromISO('2017-03-04'),
        gender: 'Male',
        nationality: 'Ghanaian',
        residentialLocation: 'Tema',
        medicalInfo: 'None',
      })
    const kwesi = await learner('Kwesi')
    const abena = await learner('Abena')
    // Kwesi was billed for Cycle One (unpaid) on INV for that cycle; Abena is new.
    const oneFee = 250000
    const enrollment = await Enrollment.create({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      learnerId: kwesi.id,
      termId: cycleOne.id,
      status: EnrollmentStatus.ACTIVE,
      price: oneFee,
      currency: 'GHS',
    })
    const cycleOnePayment = await TermPayment.create({
      enrollmentId: enrollment.id,
      termId: cycleOne.id,
      amount: oneFee,
      currency: 'GHS',
      status: PaymentStatus.PENDING,
    })
    const cycleOneInvoice = await Purchase.create({
      schoolId: school.id,
      signupId: signup.id,
      swimYearId: swimYear.id,
      status: PurchaseStatus.PENDING,
      totalAmount: oneFee,
      currency: 'GHS',
    })
    const oneItem = await PurchaseItem.create({
      purchaseId: cycleOneInvoice.id,
      enrollmentId: enrollment.id,
      learnerId: kwesi.id,
      levelId: level.id,
      levelPublicId: level.publicId!,
      levelName: level.name,
      planId: plan.id,
      planName: plan.name,
      amount: oneFee,
      currency: 'GHS',
    })
    await EnrollmentPlan.create({
      enrollmentId: enrollment.id,
      termId: cycleOne.id,
      planId: plan.id,
      price: oneFee,
      currency: 'GHS',
      lessonsAllowed: plan.lessonsPerCycle,
      purchaseItemId: oneItem.id,
    })
    await browserContext.loginAs(user)

    const page = await visit(`${route('signups.index')}?signup=${signup.id}`)
    const card = page.getByTestId('add-plan-card')
    await page.assertVisible(card.getByText('Plans for Cycle Two'))
    await page.assertVisible(card.getByText(`Returning · renews on ${level.name}`))
    await card.getByLabel('Kwesi Owusu').selectOption(plan.publicId)
    await card.getByLabel('Abena Owusu').selectOption(plan.publicId)
    await card.getByRole('button', { name: 'Add to invoice' }).click()
    await page.assertVisible(page.getByText('Added 2 learners to the invoice.'))

    // Kwesi keeps his one enrolment, now with a Cycle Two charge and plan; Abena is enrolled.
    const kwesiEnrollments = await Enrollment.query().where('learnerId', kwesi.id)
    assert.lengthOf(kwesiEnrollments, 1)
    assert.equal(kwesiEnrollments[0].termId, cycleTwo.id)
    const charges = await TermPayment.query().where('enrollmentId', enrollment.id).orderBy('id')
    assert.deepEqual(
      charges.map((charge) => charge.termId),
      [cycleOne.id, cycleTwo.id]
    )
    assert.isNotNull(await Enrollment.findBy('learnerId', abena.id))

    // Cycle Two is a new invoice; Cycle One's is untouched.
    const purchases = await Purchase.query()
      .where('signupId', signup.id)
      .preload('items')
      .orderBy('id')
    assert.lengthOf(purchases, 2)
    assert.equal(purchases[0].totalAmount, oneFee)
    const renewal = purchases[1]
    assert.lengthOf(renewal.items, 2)
    const finance = await app.container.make(FinanceService)
    const invoice = await finance.invoice(school.id, signup.id)
    assert.equal(invoice!.purchase.id, renewal.id)
    assert.isTrue(invoice!.lines.every((line) => line.termId === cycleTwo.id))
    assert.equal(invoice!.billed, renewal.totalAmount)

    // Mark as paid settles the Cycle Two invoice only; Kwesi still owes for Cycle One.
    await page.getByRole('button', { name: 'Mark as paid' }).click()
    await page.assertVisible(page.getByText('Sign-up marked as paid.', { exact: false }))
    await renewal.refresh()
    assert.equal(renewal.status, PurchaseStatus.PAID)
    await cycleOnePayment.refresh()
    assert.equal(cycleOnePayment.amountPaid, 0)
    await cycleOneInvoice.refresh()
    assert.equal(cycleOneInvoice.status, PurchaseStatus.PENDING)

    // Paying Cycle One in full settles that invoice.
    const billing = await app.container.make(SignupBillingService)
    await billing.recordPartPayment(school.id, signup.id, {
      intent: 'record_part_payment',
      learnerId: kwesi.id,
      termId: cycleOne.id,
      amount: oneFee / 100,
    })
    await cycleOneInvoice.refresh()
    assert.equal(cycleOneInvoice.status, PurchaseStatus.PAID)
    // Mark as paid emailed one receipt; recording a payment from code sends none.
    assert.lengthOf(
      fake.mails.sent().filter((sent) => sent instanceof ReceiptMail),
      1
    )
  })
})
