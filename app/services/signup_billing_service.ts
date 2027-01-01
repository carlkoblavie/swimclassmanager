import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import mail from '@adonisjs/mail/services/main'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import CustomerPurchaseException from '#exceptions/customer_purchase_exception'
import { InvoiceMail, ReceiptMail } from '#mails/billing'
import Enrollment from '#models/enrollment'
import PaymentTransaction from '#models/payment_transaction'
import Purchase from '#models/purchase'
import Signup from '#models/signup'
import TermPayment from '#models/term_payment'
import FinanceService, { invoiceReference } from '#services/finance_service'
import { purchaseCharges } from '#services/purchase_charges'
import { EnrollmentStatus } from '#values/enrollment_status'
import { PaymentStatus } from '#values/payment_status'
import { PurchaseStatus } from '#values/purchase_status'
import type { Infer } from '@vinejs/vine/types'
import type { recordPartPaymentValidator } from '#validators/signup'

type RecordPartPaymentInput = Infer<typeof recordPartPaymentValidator>

/** A payment just recorded, for its receipt: how much, and what it was for. */
export type RecordedPayment = { amount: number; forWhat: string }

@inject()
export default class SignupBillingService {
  constructor(protected finance: FinanceService) {}

  /**
   * Emails the family its invoice and marks it sent. Replies reach `replyTo`, the staff
   * member sending it. Null when the sign-up has no purchase to invoice.
   */
  async emailInvoice(schoolId: number, signupId: number, replyTo: string) {
    const invoice = await this.finance.invoice(schoolId, signupId)
    if (!invoice || invoice.lines.length === 0) {
      return null
    }

    await mail.send(
      new InvoiceMail(this.statement(invoice), replyTo, {
        issuedOn: invoice.issuedOn,
        dueOn: invoice.dueOn,
      })
    )
    if (!invoice.purchase.invoiceSentAt) {
      invoice.purchase.invoiceSentAt = DateTime.now()
      await invoice.purchase.save()
    }
    return invoice
  }

  /** Emails the family a receipt for a payment just recorded, with the balance after it. */
  async emailReceipt(
    schoolId: number,
    signupId: number,
    payment: RecordedPayment,
    replyTo: string
  ) {
    const invoice = await this.finance.invoice(schoolId, signupId)
    if (!invoice || payment.amount <= 0) {
      return
    }
    await mail.send(
      new ReceiptMail(this.statement(invoice), replyTo, { ...payment, receivedOn: DateTime.now() })
    )
  }

  private statement(invoice: NonNullable<Awaited<ReturnType<FinanceService['invoice']>>>) {
    return {
      schoolName: invoice.school.name,
      paymentInstructions: invoice.school.paymentInstructions,
      contactName: invoice.signup.contactName,
      contactEmail: invoice.signup.contactEmail,
      reference: invoice.reference,
      lines: invoice.lines,
      billed: invoice.billed,
      paid: invoice.paid,
      balance: invoice.balance,
    }
  }

  async closeEnquiry(schoolId: number, signupId: number): Promise<Signup | null> {
    const signup = await this.enquirySignup(schoolId, signupId)
    if (!signup) {
      return null
    }

    signup.closedAt = DateTime.now()
    await signup.save()

    return signup
  }

  async reopenEnquiry(schoolId: number, signupId: number): Promise<Signup | null> {
    const signup = await this.enquirySignup(schoolId, signupId)
    if (!signup) {
      return null
    }

    signup.closedAt = null
    await signup.save()

    return signup
  }

  async markInvoiceSent(schoolId: number, signupId: number): Promise<Purchase | null> {
    const purchase = await this.latestPurchase(schoolId, signupId)
    if (!purchase) {
      return null
    }

    if (!purchase.invoiceSentAt) {
      purchase.invoiceSentAt = DateTime.now()
      await purchase.save()
    }

    return purchase
  }

  async markPaid(
    schoolId: number,
    signupId: number
  ): Promise<{ purchase: Purchase; payment: RecordedPayment } | null> {
    return db.transaction(async (trx) => {
      const purchase = await Purchase.query({ client: trx })
        .where('schoolId', schoolId)
        .where('signupId', signupId)
        .whereNot('status', PurchaseStatus.CANCELLED)
        .preload('items')
        .orderBy('createdAt', 'desc')
        .orderBy('id', 'desc')
        .forUpdate()
        .first()

      if (!purchase) {
        return null
      }

      // Offboarded learners' cancelled enrolments stay on the purchase but are no longer billed.
      const liveItemEnrollments = purchase.items.length
        ? await Enrollment.query({ client: trx })
            .whereIn(
              'id',
              purchase.items.map((item) => item.enrollmentId)
            )
            .whereNot('status', EnrollmentStatus.CANCELLED)
            .select('id')
        : null
      // Only this invoice's cycles: a renewal's invoice doesn't settle an earlier cycle's.
      const owed = liveItemEnrollments
        ? await purchaseCharges(purchase.items, {
            client: trx,
            enrollmentIds: liveItemEnrollments.map((enrollment) => enrollment.id),
          })
        : await TermPayment.query({ client: trx }).whereIn(
            'enrollmentId',
            await this.enrollmentIdsForSignup(purchase.signupId, purchase.swimYearId, trx)
          )

      // What this marks as received: whatever was still owed on the purchase's charges.
      const settled = owed.reduce(
        (total, payment) => total + Math.max(payment.amount - payment.amountPaid, 0),
        0
      )
      const payment = { amount: settled, forWhat: `invoice ${invoiceReference(purchase)}` }

      if (purchase.status === PurchaseStatus.PAID) {
        await this.syncPaidEnrollments(owed, null, trx)
        return { purchase, payment }
      }

      const paidAt = DateTime.now()
      purchase.useTransaction(trx)
      purchase.merge({
        status: PurchaseStatus.PAID,
        paidAt,
        failedAt: null,
        invoiceSentAt: purchase.invoiceSentAt ?? paidAt,
      })
      await purchase.save()

      const transaction = await PaymentTransaction.create(
        {
          purchaseId: purchase.id,
          provider: 'manual',
          providerReference: this.manualReference(purchase),
          status: PaymentStatus.SUCCESS,
          amount: purchase.totalAmount,
          currency: purchase.currency,
          paidAt,
          failedAt: null,
          providerPayload: JSON.stringify({ source: 'admin' }),
        },
        { client: trx }
      )

      await this.syncPaidEnrollments(owed, transaction, trx, paidAt)

      return { purchase, payment }
    })
  }

  async recordPartPayment(
    schoolId: number,
    signupId: number,
    input: RecordPartPaymentInput
  ): Promise<RecordedPayment> {
    return db.transaction(async (trx) => {
      const enrollment = await Enrollment.query({ client: trx })
        .where('schoolId', schoolId)
        .where('learnerId', input.learnerId)
        .whereHas('learner', (learnerQuery) => learnerQuery.where('signupId', signupId))
        // A learner can have an enrolment per swim year: take the one billed for this term.
        .whereHas('termPayments', (payments) => payments.where('termId', input.termId))
        .whereNot('status', EnrollmentStatus.CANCELLED)
        .preload('learner')
        .first()

      if (!enrollment) {
        throw new CustomerPurchaseException('This learner is not part of the selected sign-up.')
      }

      const payment = await TermPayment.query({ client: trx })
        .where('enrollmentId', enrollment.id)
        .where('termId', input.termId)
        .preload('term')
        .forUpdate()
        .first()

      if (!payment) {
        throw new CustomerPurchaseException('No payment is due for this learner and term.')
      }

      const amountMinor = Math.round(input.amount * 100)
      const outstanding = payment.amount - payment.amountPaid
      if (amountMinor > outstanding) {
        throw new CustomerPurchaseException('The payment cannot exceed the remaining balance.')
      }

      const amountPaid = payment.amountPaid + amountMinor
      const isPaid = amountPaid >= payment.amount
      payment.useTransaction(trx)
      payment.merge({
        amountPaid,
        status: isPaid ? PaymentStatus.SUCCESS : PaymentStatus.PARTIAL,
        provider: 'manual',
        paidAt: isPaid ? DateTime.now() : null,
      })
      await payment.save()

      if (enrollment.status === EnrollmentStatus.PENDING) {
        enrollment.useTransaction(trx)
        enrollment.merge({ status: EnrollmentStatus.ACTIVE, reservedUntil: null })
        await enrollment.save()
      }

      if (isPaid) {
        await this.settlePurchaseIfPaid(payment, trx)
      }

      const learnerName = `${enrollment.learner.firstName} ${enrollment.learner.lastName}`
      return { amount: amountMinor, forWhat: `${learnerName}, ${payment.term.name}` }
    })
  }

  /**
   * Part payments that together cover everything on a purchase make it paid, just as
   * "Mark as paid" does, so the sign-up and Finance show it as paid.
   */
  private async settlePurchaseIfPaid(paid: TermPayment, trx: TransactionClientContract) {
    // An enrolment renewed each cycle is on several invoices: settle the one billing this charge.
    const purchases = await Purchase.query({ client: trx })
      .whereHas('items', (items) => items.where('enrollmentId', paid.enrollmentId))
      .whereNotIn('status', [PurchaseStatus.PAID, PurchaseStatus.CANCELLED])
      .preload('items', (items) => items.preload('enrollment'))
    for (const purchase of purchases) {
      const charges = await purchaseCharges(purchase.items, {
        client: trx,
        enrollmentIds: purchase.items
          .filter((item) => item.enrollment.status !== EnrollmentStatus.CANCELLED)
          .map((item) => item.enrollmentId),
      })
      if (
        charges.some((charge) => charge.id === paid.id) &&
        charges.every((charge) => charge.amountPaid >= charge.amount)
      ) {
        purchase.useTransaction(trx)
        purchase.merge({ status: PurchaseStatus.PAID, paidAt: DateTime.now(), failedAt: null })
        await purchase.save()
      }
    }
  }

  private async syncPaidEnrollments(
    payments: TermPayment[],
    transaction: PaymentTransaction | null,
    trx: TransactionClientContract,
    paidAt = DateTime.now()
  ) {
    if (payments.length === 0) {
      return
    }

    await Enrollment.query({ client: trx })
      .whereIn('id', [...new Set(payments.map((payment) => payment.enrollmentId))])
      // A withdrawn learner paying off what they owe stays withdrawn.
      .whereNot('status', EnrollmentStatus.WITHDRAWN)
      .update({
        status: EnrollmentStatus.ACTIVE,
        reservedUntil: null,
      })
    for (const payment of payments) {
      await TermPayment.query({ client: trx })
        .where('id', payment.id)
        .update({
          status: PaymentStatus.SUCCESS,
          amountPaid: payment.amount,
          provider: transaction?.provider ?? 'manual',
          // Each charge needs its own reference (the column is unique), even on one payment.
          providerReference: transaction ? `${transaction.providerReference}:${payment.id}` : null,
          paymentTransactionId: transaction?.id ?? null,
          paidAt: paidAt.toSQL({ includeOffset: false }),
        })
    }
  }

  private async enrollmentIdsForSignup(
    signupId: number,
    swimYearId: number,
    trx: TransactionClientContract
  ): Promise<number[]> {
    const enrollments = await Enrollment.query({ client: trx })
      .whereHas('learner', (learnerQuery) => learnerQuery.where('signupId', signupId))
      .where('swimYearId', swimYearId)
      .whereNot('status', EnrollmentStatus.CANCELLED)
      .select('id')

    return enrollments.map((enrollment) => enrollment.id)
  }

  private latestPurchase(schoolId: number, signupId: number): Promise<Purchase | null> {
    return Purchase.query()
      .where('schoolId', schoolId)
      .where('signupId', signupId)
      .whereNot('status', PurchaseStatus.CANCELLED)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .first()
  }

  private async enquirySignup(schoolId: number, signupId: number): Promise<Signup | null> {
    const purchase = await this.latestPurchase(schoolId, signupId)
    if (purchase) {
      return null
    }

    return Signup.query().where('id', signupId).where('schoolId', schoolId).first()
  }

  private manualReference(purchase: Purchase): string {
    return `manual:${purchase.publicId}:${Date.now()}`
  }
}
