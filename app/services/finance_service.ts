import { PurchaseStatus } from '#values/purchase_status'
import EnrollmentPlan from '#models/enrollment_plan'
import { purchaseCharges } from '#services/purchase_charges'
import { DateTime } from 'luxon'
import type Purchase from '#models/purchase'
import Enrollment from '#models/enrollment'
import Signup from '#models/signup'
import Term from '#models/term'
import TermPayment from '#models/term_payment'
import { currentCyclePlan } from '#services/enrollment_plan_summary'
import { EnrollmentStatus } from '#values/enrollment_status'

export function formatMoney(minorUnits: number, currency = 'GHS'): string {
  return `${currency} ${(minorUnits / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function invoiceReference(purchase: Pick<Purchase, 'id'>): string {
  return `INV-${String(purchase.id).padStart(4, '0')}`
}

/** What one learner owes for one cycle: a term payment, with the names people recognise. */
export type BillLine = {
  signupId: number
  learnerId: number
  learnerName: string
  levelName: string
  planName: string | null
  termId: number
  cycleName: string
  cycleStartsOn: DateTime
  amount: number
  paid: number
  balance: number
  // The learner has withdrawn; what they still owe is kept, but shown apart.
  withdrawn: boolean
}

export type FamilyStatus = 'paid' | 'part_paid' | 'invoice_sent' | 'not_invoiced'

const NOT_BILLED = [EnrollmentStatus.CANCELLED, EnrollmentStatus.EXPIRED]

/**
 * Who owes what. The amounts come from term payments (one per learner per cycle), which the
 * sign-up and payment flows already keep up to date, so this only reads and totals them.
 */
export default class FinanceService {
  /** The school's cycles, earliest first, with the one to open on. */
  async cycles(schoolId: number) {
    const terms = await Term.query()
      .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', schoolId))
      .preload('swimYear')
      .orderBy('startsOn')
      .orderBy('id')
    const today = DateTime.now().toISODate()!
    const current =
      terms.find((t) => t.startsOn.toISODate()! <= today && t.endsOn.toISODate()! >= today) ??
      terms.find((t) => t.startsOn.toISODate()! > today) ??
      terms.at(-1) ??
      null
    return { terms, current }
  }

  /**
   * One cycle's totals and a row per family that was billed for it, leaving out learners who
   * withdrew. Those who withdrew and still owe come separately, under `withdrawn`.
   */
  async cycleSummary(schoolId: number, term: Term) {
    const all = await this.lines(schoolId, (query) => query.where('termId', term.id))
    const staying = await this.familySummary(
      term,
      all.filter((line) => !line.withdrawn)
    )
    const withdrawn = await this.familySummary(
      term,
      all.filter((line) => line.withdrawn && line.balance > 0)
    )
    return { ...staying, withdrawn }
  }

  private async familySummary(term: Term, lines: BillLine[]) {
    const bySignup = new Map<number, BillLine[]>()
    for (const line of lines) {
      bySignup.set(line.signupId, [...(bySignup.get(line.signupId) ?? []), line])
    }

    const signups = bySignup.size
      ? await Signup.query()
          .whereIn('id', [...bySignup.keys()])
          .preload('purchases', (purchases) =>
            purchases
              .whereNot('status', PurchaseStatus.CANCELLED)
              .orderBy('createdAt', 'desc')
              .orderBy('id', 'desc')
          )
      : []

    // Each cycle has its own invoice once families renew: the purchases whose plans are for it.
    const cyclePlans = await EnrollmentPlan.query()
      .where('termId', term.id)
      .whereNotNull('purchaseItemId')
      .preload('purchaseItem')
    const cyclePurchaseIds = new Set(cyclePlans.map((row) => row.purchaseItem.purchaseId))

    const overdue = DateTime.now().startOf('day') >= term.startsOn.startOf('day')
    const families = signups.map((signup) => {
      const familyLines = bySignup.get(signup.id)!
      const purchase =
        signup.purchases.find((candidate) => cyclePurchaseIds.has(candidate.id)) ??
        signup.purchases[0] ??
        null
      const totals = sum(familyLines)
      const status: FamilyStatus =
        totals.balance === 0
          ? 'paid'
          : totals.paid > 0
            ? 'part_paid'
            : purchase?.invoiceSentAt
              ? 'invoice_sent'
              : 'not_invoiced'
      return {
        signupId: signup.id,
        contactName: signup.contactName,
        contactEmail: signup.contactEmail,
        contactPhone: signup.contactPhone,
        whatsapp: signup.whatsapp,
        invoiceReference: purchase ? invoiceReference(purchase) : null,
        // Email invoice sends the family's latest invoice, so it's offered on that cycle only.
        canEmailInvoice: purchase !== null && purchase.id === signup.purchases[0]?.id,
        invoiceSentOn: purchase?.invoiceSentAt?.toFormat('d LLL yyyy') ?? null,
        learners: familyLines.map((line) => line.learnerName),
        // Each learner's own line, so the family card shows who is on which plan.
        lines: familyLines.map((line) => ({
          learnerId: line.learnerId,
          name: line.learnerName,
          plan: [line.levelName, line.planName].filter(Boolean).join(' · '),
          amount: line.amount,
          balance: line.balance,
        })),
        status,
        overdue: overdue && totals.balance > 0,
        ...totals,
      }
    })

    families.sort((a, b) => b.balance - a.balance || a.contactName.localeCompare(b.contactName))
    return { totals: sum(lines), families }
  }

  /**
   * A family's invoice: every learner line on its latest purchase, due when the earliest of
   * their cycles starts. Null when the sign-up has no purchase (an enquiry).
   */
  async invoice(schoolId: number, signupId: number) {
    const signup = await Signup.query()
      .where('id', signupId)
      .where('schoolId', schoolId)
      .preload('school')
      .preload('purchases', (purchases) =>
        purchases
          .whereNot('status', PurchaseStatus.CANCELLED)
          .orderBy('createdAt', 'desc')
          .orderBy('id', 'desc')
          .preload('items')
      )
      .firstOrFail()
    const purchase = signup.purchases[0]
    if (!purchase) {
      return null
    }

    // Only the cycles this invoice was bought for, not an enrolment's earlier cycles.
    const charges = await purchaseCharges(purchase.items)
    const chargeIds = charges.map((charge) => charge.id)
    const lines = chargeIds.length
      ? await this.lines(schoolId, (query) => query.whereIn('id', chargeIds))
      : []
    const dueOn = lines.map((line) => line.cycleStartsOn).sort((a, b) => +a - +b)[0] ?? null

    return {
      signup,
      purchase,
      school: signup.school,
      reference: invoiceReference(purchase),
      issuedOn: DateTime.now(),
      dueOn,
      lines,
      ...sum(lines),
    }
  }

  /** Every bill line for these learners, across all cycles, withdrawn ones included. */
  async learnerLines(schoolId: number, learnerIds: number[]) {
    return this.lines(schoolId, (query) =>
      query.whereIn(
        'enrollmentId',
        Enrollment.query().select('id').whereIn('learnerId', learnerIds)
      )
    )
  }

  private async lines(
    schoolId: number,
    scope: (query: ReturnType<typeof TermPayment.query>) => void
  ): Promise<BillLine[]> {
    const query = TermPayment.query()
      .whereHas('enrollment', (enrollments) =>
        enrollments.where('schoolId', schoolId).whereNotIn('status', NOT_BILLED)
      )
      .preload('term')
      .preload('enrollment', (enrollments) =>
        enrollments
          .preload('learner')
          .preload('level')
          .preload('plans', (plans) => plans.preload('plan'))
      )
      .orderBy('id')
    scope(query)
    const payments = await query

    return payments
      .filter((payment) => payment.enrollment.learner.signupId !== null)
      .map((payment) => {
        const { enrollment } = payment
        const planRow = currentCyclePlan(
          enrollment.plans.filter((row) => row.termId === payment.termId),
          payment.termId
        )
        return {
          signupId: enrollment.learner.signupId!,
          learnerId: enrollment.learnerId,
          learnerName: `${enrollment.learner.firstName} ${enrollment.learner.lastName}`,
          levelName: enrollment.level.name,
          planName: planRow?.plan?.name ?? null,
          termId: payment.termId,
          cycleName: payment.term.name,
          cycleStartsOn: payment.term.startsOn,
          amount: payment.amount,
          paid: Math.min(payment.amountPaid, payment.amount),
          balance: Math.max(payment.amount - payment.amountPaid, 0),
          withdrawn: enrollment.status === EnrollmentStatus.WITHDRAWN,
        }
      })
  }
}

function sum(lines: Pick<BillLine, 'amount' | 'paid' | 'balance'>[]) {
  return lines.reduce(
    (total, line) => ({
      billed: total.billed + line.amount,
      paid: total.paid + line.paid,
      balance: total.balance + line.balance,
    }),
    { billed: 0, paid: 0, balance: 0 }
  )
}
