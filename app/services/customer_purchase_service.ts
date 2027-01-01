import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { randomUUID } from 'node:crypto'
import env from '#start/env'
import { appUrl } from '#config/app'
import CustomerPurchaseException from '#exceptions/customer_purchase_exception'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import PaymentTransaction from '#models/payment_transaction'
import Purchase from '#models/purchase'
import Signup from '#models/signup'
import SwimYear from '#models/swim_year'
import TermPayment from '#models/term_payment'
import PaystackClient from '#services/paystack_client'
import PlanCatalogLookup, { type CatalogEntry } from '#services/plan_catalog_lookup'
import { EnrollmentStatus } from '#values/enrollment_status'
import { PaymentStatus } from '#values/payment_status'
import { PurchaseStatus } from '#values/purchase_status'
import type Learner from '#models/learner'
import type Level from '#models/level'
import type School from '#models/school'
import type Term from '#models/term'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { Infer } from '@vinejs/vine/types'
import type { initializeCustomerPurchaseValidator } from '#validators/customer_purchase'
import { purchaseCycle } from '#services/school_cycles'

const RESERVATION_MINUTES = 30

type CheckoutInput = Infer<typeof initializeCustomerPurchaseValidator>
type LearnerInput = NonNullable<CheckoutInput['learners']>[number]

@inject()
export default class CustomerPurchaseService {
  constructor(
    protected paystack: PaystackClient,
    protected catalog: PlanCatalogLookup
  ) {}

  async captureInquiry(school: School, input: CheckoutInput): Promise<Signup> {
    return Signup.create({
      schoolId: school.id,
      contactName: input.contactName,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone,
      whatsapp: input.whatsapp,
      registrantRole: input.registrantRole ?? null,
      message: input.message ?? null,
    })
  }

  async captureRegistration(school: School, input: CheckoutInput): Promise<Signup> {
    const learnerInputs = input.learners ?? []
    if (learnerInputs.length === 0) {
      throw new CustomerPurchaseException('Add at least one learner to continue.')
    }

    const swimYear = await this.loadSwimYear(school)
    const terms = (swimYear.$preloaded as { terms?: Term[] }).terms ?? []
    if (terms.length === 0) {
      throw new CustomerPurchaseException('No terms are set up for this swim year.')
    }
    const billableTerms = this.billableTerms(terms)

    const entries = await this.catalog.resolve(
      school,
      learnerInputs.map((learner) => this.productPublicId(learner))
    )

    // A registration is a manual-invoice purchase: it is created PENDING (no
    // Paystack transaction) so it enters the invoice pipeline and the school can
    // mark it invoice-sent, then paid, from the sign-ups screen.
    const signup = await db.transaction(async (trx) => {
      const created = await Signup.create(
        {
          schoolId: school.id,
          contactName: input.contactName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          whatsapp: input.whatsapp,
          registrantRole: input.registrantRole ?? null,
          message: input.message ?? null,
        },
        { client: trx }
      )

      const purchase = await Purchase.create(
        {
          schoolId: school.id,
          signupId: created.id,
          swimYearId: swimYear.id,
          status: PurchaseStatus.PENDING,
          totalAmount: 0,
          currency: 'GHS',
        },
        { client: trx }
      )

      let totalAmount = 0

      for (const learnerInput of learnerInputs) {
        const { itemAmount } = await this.purchaseLearner({
          school,
          signup: created,
          purchase,
          swimYear,
          billableTerms,
          learnerInput,
          entry: entries.get(this.productPublicId(learnerInput)),
          reservedUntil: null,
          trx,
        })
        totalAmount += itemAmount
      }

      purchase.useTransaction(trx)
      purchase.merge({ totalAmount })
      await purchase.save()

      return created
    })

    await signup.load('learners')
    return signup
  }

  /** The swim year and cycle a plan bought today is for; throws when none is left. */
  async planCycle(school: School): Promise<{ swimYear: SwimYear; term: Term }> {
    const swimYear = await this.loadSwimYear(school)
    const [term] = this.billableTerms((swimYear.$preloaded as { terms?: Term[] }).terms ?? [])
    return { swimYear, term }
  }

  /**
   * Puts learners already on a sign-up on a plan for the cycle a purchase is for today. A new
   * learner (such as an imported one) is enrolled the way a registration does. A returning
   * learner, enrolled this swim year for an earlier cycle, is renewed: their enrolment gets a
   * plan and a charge for this cycle, on a plan of the same level. They join the family's
   * open invoice for this cycle when it hasn't been sent yet, else a new one, so each cycle is
   * billed on its own invoice.
   */
  async addPlans(
    school: School,
    signupId: number,
    choices: { learnerId: number; planPublicId: string }[]
  ): Promise<number> {
    if (choices.length === 0) {
      throw new CustomerPurchaseException('Choose a plan for at least one learner.')
    }

    const signup = await Signup.query()
      .where('id', signupId)
      .where('schoolId', school.id)
      .preload('learners')
      .firstOrFail()
    const { swimYear, term } = await this.planCycle(school)
    const billableTerms = [term]
    const learners = choices.map((choice) => {
      const learner = signup.learners.find((candidate) => candidate.id === choice.learnerId)
      if (!learner) {
        throw new CustomerPurchaseException('This learner is not part of the selected sign-up.')
      }
      if (learner.offboardedAt) {
        throw new CustomerPurchaseException(
          `${learner.firstName} has withdrawn. Undo offboarding before adding a plan.`
        )
      }
      return learner
    })
    const enrollments = await Enrollment.query()
      .whereIn(
        'learnerId',
        learners.map((learner) => learner.id)
      )
      .where('swimYearId', swimYear.id)
      .whereNot('status', EnrollmentStatus.CANCELLED)
      .preload('level')
      .preload('termPayments')
    const entries = await this.catalog.resolve(
      school,
      choices.map((choice) => choice.planPublicId)
    )
    for (const [index, choice] of choices.entries()) {
      const learner = learners[index]
      const enrollment = enrollments.find((candidate) => candidate.learnerId === learner.id)
      if (!enrollment) {
        continue
      }
      const name = `${learner.firstName} ${learner.lastName}`
      if (enrollment.termPayments.some((payment) => payment.termId === term.id)) {
        throw new CustomerPurchaseException(`${name} already has a plan for ${term.name}.`)
      }
      const entry = entries.get(choice.planPublicId)
      if (entry && entry.level.id !== enrollment.levelId) {
        throw new CustomerPurchaseException(
          `${name} is on ${enrollment.level.name}, so renew them on a ${enrollment.level.name} plan.`
        )
      }
    }

    await db.transaction(async (trx) => {
      const latest = await Purchase.query({ client: trx })
        .where('signupId', signup.id)
        .orderBy('createdAt', 'desc')
        .orderBy('id', 'desc')
        .preload('items')
        .first()
      // The open invoice takes these plans only when everything on it is for this cycle too.
      const latestPlans = latest?.items.length
        ? await EnrollmentPlan.query({ client: trx }).whereIn(
            'purchaseItemId',
            latest.items.map((item) => item.id)
          )
        : []
      const purchase =
        latest &&
        latest.status === PurchaseStatus.PENDING &&
        !latest.invoiceSentAt &&
        latest.swimYearId === swimYear.id &&
        latestPlans.length >= latest.items.length &&
        latestPlans.every((row) => row.termId === term.id)
          ? latest
          : await Purchase.create(
              {
                schoolId: school.id,
                signupId: signup.id,
                swimYearId: swimYear.id,
                status: PurchaseStatus.PENDING,
                totalAmount: 0,
                currency: 'GHS',
              },
              { client: trx }
            )

      let totalAmount = purchase.totalAmount
      for (const [index, choice] of choices.entries()) {
        const enrollment = enrollments.find(
          (candidate) => candidate.learnerId === learners[index].id
        )
        if (enrollment) {
          totalAmount += await this.renewLearner({
            purchase,
            enrollment,
            term,
            entry: entries.get(choice.planPublicId),
            trx,
          })
          continue
        }
        const { itemAmount } = await this.purchaseLearner({
          school,
          signup,
          purchase,
          swimYear,
          billableTerms,
          learner: learners[index],
          entry: entries.get(choice.planPublicId),
          reservedUntil: null,
          trx,
        })
        totalAmount += itemAmount
      }

      purchase.useTransaction(trx)
      purchase.merge({ totalAmount })
      await purchase.save()

      // A family with a plan is no longer an enquiry, so it can't stay closed.
      if (signup.closedAt) {
        signup.useTransaction(trx)
        signup.closedAt = null
        await signup.save()
      }
    })

    return choices.length
  }

  async initialize(
    school: School,
    input: CheckoutInput,
    context: { organisationSlug: string; schoolSlug: string }
  ) {
    const learnerInputs = input.learners ?? []
    if (learnerInputs.length === 0) {
      throw new CustomerPurchaseException('Add at least one learner to continue.')
    }

    const swimYear = await this.loadSwimYear(school)
    const terms = (swimYear.$preloaded as { terms?: Term[] }).terms ?? []
    if (terms.length === 0) {
      throw new CustomerPurchaseException('No terms are set up for this swim year.')
    }
    const billableTerms = this.billableTerms(terms)

    const entries = await this.catalog.resolve(
      school,
      learnerInputs.map((learner) => this.productPublicId(learner))
    )
    const reference = this.makeReference()

    const checkout = await db.transaction(async (trx) => {
      const signup = await Signup.create(
        {
          schoolId: school.id,
          contactName: input.contactName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          whatsapp: input.whatsapp ?? null,
          registrantRole: input.registrantRole ?? null,
          message: input.message ?? null,
        },
        { client: trx }
      )

      const purchase = await Purchase.create(
        {
          schoolId: school.id,
          signupId: signup.id,
          swimYearId: swimYear.id,
          status: PurchaseStatus.PENDING,
          totalAmount: 0,
          currency: 'GHS',
        },
        { client: trx }
      )

      let totalAmount = 0
      const purchasedLevels: Array<{ publicId: string; name: string }> = []

      for (const learnerInput of learnerInputs) {
        const { level, itemAmount } = await this.purchaseLearner({
          school,
          signup,
          purchase,
          swimYear,
          billableTerms,
          learnerInput,
          entry: entries.get(this.productPublicId(learnerInput)),
          reservedUntil: DateTime.now().plus({ minutes: RESERVATION_MINUTES }),
          trx,
        })
        totalAmount += itemAmount
        purchasedLevels.push({ publicId: level.publicId!, name: level.name })
      }

      purchase.merge({ totalAmount })
      await purchase.save()

      const transaction = await purchase.related('transactions').create({
        provider: 'paystack',
        providerReference: reference,
        status: PaymentStatus.PENDING,
        amount: totalAmount,
        currency: 'GHS',
      })

      return { purchase, transaction, purchasedLevels }
    })

    try {
      const initialized = await this.paystack.initialize({
        email: input.contactEmail,
        amount: checkout.purchase.totalAmount,
        currency: checkout.purchase.currency,
        reference,
        callbackUrl: this.callbackUrl(reference, context),
        metadata: {
          purchasePublicId: checkout.purchase.publicId,
          schoolSlug: context.schoolSlug,
          organisationSlug: context.organisationSlug,
          levelPublicIds: checkout.purchasedLevels.map((level) => level.publicId),
        },
      })

      checkout.transaction.merge({
        accessCode: initialized.accessCode,
        authorizationUrl: initialized.authorizationUrl,
        providerPayload: JSON.stringify(initialized.raw),
      })
      await checkout.transaction.save()

      return {
        purchase: checkout.purchase,
        transaction: checkout.transaction,
        authorizationUrl: initialized.authorizationUrl,
        accessCode: initialized.accessCode,
        reference: initialized.reference,
      }
    } catch (error) {
      await this.markInitializationFailed(checkout.transaction)
      throw error
    }
  }

  async verify(reference: string) {
    const verified = await this.paystack.verify(reference)
    return this.settle(reference, {
      status: verified.status,
      amount: verified.amount,
      currency: verified.currency,
      paidAt: verified.paidAt,
      raw: verified.raw,
    })
  }

  async settleWebhook(
    rawBody: string | null,
    signature: string | undefined,
    body: Record<string, any>
  ) {
    if (!rawBody || !this.paystack.verifyWebhookSignature(rawBody, signature)) {
      throw new CustomerPurchaseException('Invalid Paystack webhook signature.')
    }

    const reference = body?.data?.reference
    if (typeof reference !== 'string' || reference.length === 0) {
      throw new CustomerPurchaseException('Paystack webhook is missing a reference.')
    }

    return this.verify(reference)
  }

  private async settle(
    reference: string,
    verification: {
      status: string
      amount: number
      currency: string
      paidAt: string | null
      raw: unknown
    }
  ) {
    return db.transaction(async (trx) => {
      const transaction = await PaymentTransaction.query({ client: trx })
        .where('providerReference', reference)
        .forUpdate()
        .firstOrFail()

      const purchase = await Purchase.query({ client: trx })
        .where('id', transaction.purchaseId)
        .preload('items')
        .firstOrFail()

      if (transaction.status === PaymentStatus.SUCCESS && purchase.status === PurchaseStatus.PAID) {
        return { purchase, transaction }
      }

      if (
        verification.status !== PaymentStatus.SUCCESS ||
        verification.amount !== transaction.amount ||
        verification.currency !== transaction.currency
      ) {
        await this.markFailedPurchase(purchase, transaction, verification.raw)
        return { purchase, transaction }
      }

      const paidAt = verification.paidAt ? DateTime.fromISO(verification.paidAt) : DateTime.now()
      transaction.merge({
        status: PaymentStatus.SUCCESS,
        providerPayload: JSON.stringify(verification.raw),
        paidAt,
        failedAt: null,
      })
      await transaction.save()

      purchase.merge({
        status: PurchaseStatus.PAID,
        paidAt,
        failedAt: null,
      })
      await purchase.save()

      const enrollmentIds = purchase.items.length
        ? purchase.items.map((item) => item.enrollmentId)
        : await this.enrollmentIdsForSignup(purchase.signupId, purchase.swimYearId, trx)
      const paidAtSql = paidAt.toSQL({ includeOffset: false })
      await Enrollment.query({ client: trx })
        .whereIn('id', enrollmentIds)
        .whereNot('status', EnrollmentStatus.WITHDRAWN)
        .update({ status: EnrollmentStatus.ACTIVE, reservedUntil: null })
      await TermPayment.query({ client: trx })
        .whereIn('enrollmentId', enrollmentIds)
        .update({
          status: PaymentStatus.SUCCESS,
          amountPaid: db.raw('??', ['amount']),
          provider: 'paystack',
          paymentTransactionId: transaction.id,
          paidAt: paidAtSql,
        })

      return { purchase, transaction }
    })
  }

  private async enrollmentIdsForSignup(
    signupId: number,
    swimYearId: number,
    trx: TransactionClientContract
  ): Promise<number[]> {
    const enrollments = await Enrollment.query({ client: trx })
      .whereHas('learner', (learnerQuery) => learnerQuery.where('signupId', signupId))
      .where('swimYearId', swimYearId)
      .select('id')

    return enrollments.map((enrollment) => enrollment.id)
  }

  private async markInitializationFailed(transaction: PaymentTransaction) {
    await db.transaction(async (trx) => {
      const failedTransaction = await PaymentTransaction.findOrFail(transaction.id, { client: trx })
      const purchase = await Purchase.query({ client: trx })
        .where('id', failedTransaction.purchaseId)
        .preload('items')
        .firstOrFail()

      await this.markFailedPurchase(purchase, failedTransaction, null)
    })
  }

  private async markFailedPurchase(
    purchase: Purchase,
    transaction: PaymentTransaction,
    providerPayload: unknown
  ) {
    const failedAt = DateTime.now()
    transaction.merge({
      status: PaymentStatus.FAILED,
      providerPayload: providerPayload
        ? JSON.stringify(providerPayload)
        : transaction.providerPayload,
      failedAt,
    })
    await transaction.save()

    purchase.merge({
      status: PurchaseStatus.FAILED,
      failedAt,
    })
    await purchase.save()

    const enrollmentIds = purchase.items.map((item) => item.enrollmentId)
    if (enrollmentIds.length > 0) {
      await Enrollment.query({ client: purchase.$trx }).whereIn('id', enrollmentIds).update({
        status: EnrollmentStatus.CANCELLED,
        reservedUntil: null,
      })
      await TermPayment.query({ client: purchase.$trx })
        .whereIn('enrollmentId', enrollmentIds)
        .update({
          status: PaymentStatus.FAILED,
        })
    }
  }

  /**
   * A purchase buys a plan for one cycle: the one running today, else the next to start, with
   * the plan's full allowance whenever in the cycle it is bought.
   */
  private billableTerms(terms: Term[]): Term[] {
    const term = purchaseCycle(terms, DateTime.now())
    if (!term) {
      throw new CustomerPurchaseException('Every cycle of this swim year has ended.')
    }
    return [term]
  }

  private async loadSwimYear(school: School): Promise<SwimYear> {
    const today = DateTime.now().toISODate()!
    const swimYears = await SwimYear.query()
      .where('schoolId', school.id)
      .where('endsOn', '>=', today)
      .preload('terms', (termsQuery) => termsQuery.orderBy('position'))
      .orderBy('startsOn')

    const swimYear = swimYears.find((year) => year.status === 'current') ?? swimYears[0]
    if (!swimYear) {
      throw new CustomerPurchaseException('No active swim year is set up for this school.')
    }

    return swimYear
  }

  /**
   * A returning learner's plan for another cycle of the swim year: a charge and a plan row for
   * that cycle on their existing enrolment, and a line on `purchase`. Their enrolment moves to
   * the new cycle; no new capacity is taken, since the enrolment already holds its place.
   */
  private async renewLearner(input: {
    purchase: Purchase
    enrollment: Enrollment
    term: Term
    entry: CatalogEntry | undefined
    trx: TransactionClientContract
  }): Promise<number> {
    const { purchase, enrollment, term, entry, trx } = input
    if (!entry) {
      throw new CustomerPurchaseException('One or more selected plans are not available.')
    }
    const { level, plan } = entry
    const price = entry.fee

    enrollment.useTransaction(trx)
    await enrollment.related('termPayments').create({
      termId: term.id,
      amount: price,
      currency: 'GHS',
      status: PaymentStatus.PENDING,
    })
    const item = await purchase.related('items').create({
      enrollmentId: enrollment.id,
      learnerId: enrollment.learnerId,
      levelId: level.id,
      levelPublicId: level.publicId!,
      levelName: level.name,
      planId: plan.id,
      planName: plan.name,
      amount: price,
      currency: 'GHS',
    })
    await enrollment.related('plans').create({
      termId: term.id,
      planId: plan.id,
      price,
      currency: 'GHS',
      lessonsAllowed: plan.lessonsPerCycle,
      purchaseItemId: item.id,
    })
    enrollment.merge({ termId: term.id, price })
    await enrollment.save()
    return price
  }

  /**
   * One learner's share of a purchase: the learner (created from `learnerInput`, or an
   * existing `learner` on the sign-up), their pending enrolment
   * on the bought level, a pending payment per billable term, the purchase
   * item, and one `enrollment_plans` row per billable term for the bought
   * plan. Capacity is always checked on the plan's level.
   */
  private async purchaseLearner(
    input: {
      school: School
      signup: Signup
      purchase: Purchase
      swimYear: SwimYear
      billableTerms: Term[]
      entry: CatalogEntry | undefined
      reservedUntil: DateTime | null
      trx: TransactionClientContract
    } & ({ learnerInput: LearnerInput } | { learner: Learner })
  ): Promise<{
    level: Level
    itemAmount: number
  }> {
    const { school, signup, purchase, swimYear, billableTerms, entry, trx } = input
    if (!entry) {
      throw new CustomerPurchaseException('One or more selected levels are not available.')
    }

    const { level, plan } = entry
    const price = entry.fee
    const itemAmount = price * billableTerms.length

    await this.assertCapacityAvailable(level, swimYear.id, trx)

    const learner =
      'learner' in input
        ? input.learner
        : await signup.related('learners').create(this.learnerAttributes(input.learnerInput))
    learner.useTransaction(trx)

    const enrollment = await Enrollment.create(
      {
        schoolId: school.id,
        levelId: level.id,
        swimYearId: swimYear.id,
        learnerId: learner.id,
        termId: billableTerms[0]?.id ?? null,
        status: EnrollmentStatus.PENDING,
        price,
        currency: 'GHS',
        reservedUntil: input.reservedUntil,
      },
      { client: trx }
    )

    await enrollment.related('termPayments').createMany(
      billableTerms.map((term) => ({
        termId: term.id,
        amount: price,
        currency: 'GHS',
        status: PaymentStatus.PENDING,
      }))
    )

    const item = await purchase.related('items').create({
      enrollmentId: enrollment.id,
      learnerId: learner.id,
      levelId: level.id,
      levelPublicId: level.publicId!,
      levelName: level.name,
      planId: plan.id,
      planName: plan.name,
      amount: itemAmount,
      currency: 'GHS',
    })

    await enrollment.related('plans').createMany(
      billableTerms.map((term) => ({
        termId: term.id,
        planId: plan.id,
        price,
        currency: 'GHS',
        lessonsAllowed: plan.lessonsPerCycle,
        purchaseItemId: item.id,
      }))
    )

    return { level, itemAmount }
  }

  // The id the customer bought by: a plan's public id, or a level's public id
  // (which resolves to that level's backfilled plan via its legacy id).
  private productPublicId(learner: LearnerInput): string {
    return 'planPublicId' in learner ? learner.planPublicId : learner.levelPublicId
  }

  // The learner's own fields, without the id of what they bought.
  private learnerAttributes(learner: LearnerInput) {
    const attributes: Partial<LearnerInput & { levelPublicId: string; planPublicId: string }> = {
      ...learner,
    }
    delete attributes.levelPublicId
    delete attributes.planPublicId
    return attributes as Omit<LearnerInput, 'levelPublicId' | 'planPublicId'>
  }

  private async assertCapacityAvailable(
    level: Level,
    swimYearId: number,
    trx: TransactionClientContract
  ): Promise<void> {
    if (level.capacity === null) {
      return
    }

    const now = DateTime.now().toSQL({ includeOffset: false })!
    const rows = await Enrollment.query({ client: trx })
      .where('levelId', level.id)
      .where('swimYearId', swimYearId)
      .where((query) => {
        query
          .where('status', EnrollmentStatus.ACTIVE)
          .orWhere((pending) =>
            pending.where('status', EnrollmentStatus.PENDING).where('reservedUntil', '>', now)
          )
      })
      .forUpdate()
      .count('* as total')

    if (Number(rows[0].$extras.total) >= level.capacity) {
      throw new CustomerPurchaseException('This level is full for the year.')
    }
  }

  private callbackUrl(
    reference: string,
    context: { organisationSlug: string; schoolSlug: string }
  ): string {
    const configured = env.get('PAYSTACK_CALLBACK_URL')
    const base =
      configured ??
      `${appUrl}/api/register/${context.organisationSlug}/${context.schoolSlug}/purchases/verify`
    const url = new URL(base)
    url.searchParams.set('reference', reference)
    return url.toString()
  }

  private makeReference(): string {
    return `sag_${DateTime.now().toFormat('yyyyLLddHHmmss')}_${randomUUID().replaceAll('-', '').slice(0, 12)}`
  }
}
