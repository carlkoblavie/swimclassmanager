import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import EnrollmentPlan from '#models/enrollment_plan'
import TermPayment from '#models/term_payment'

/**
 * The cycle charges (term payments) a purchase bills. Each item's plan rows say which cycles it
 * was bought for, so a Cycle Two renewal of an enrolment bills only Cycle Two even though the
 * enrolment also owes for Cycle One on an earlier invoice. Items from before plan rows existed
 * bill every cycle of their enrolment. Pass `enrollmentIds` to skip items (offboarded learners).
 */
export async function purchaseCharges(
  items: { id: number; enrollmentId: number }[],
  options: { client?: TransactionClientContract; enrollmentIds?: number[] } = {}
): Promise<TermPayment[]> {
  const live = options.enrollmentIds
    ? items.filter((item) => options.enrollmentIds!.includes(item.enrollmentId))
    : items
  if (live.length === 0) {
    return []
  }
  const query = { client: options.client }
  const plans = await EnrollmentPlan.query(query)
    .whereIn(
      'purchaseItemId',
      live.map((item) => item.id)
    )
    .select('purchaseItemId', 'enrollmentId', 'termId')
  const payments = await TermPayment.query(query)
    .whereIn(
      'enrollmentId',
      live.map((item) => item.enrollmentId)
    )
    .orderBy('id')
  return payments.filter((payment) =>
    live.some((item) => {
      if (item.enrollmentId !== payment.enrollmentId) {
        return false
      }
      const itemPlans = plans.filter((plan) => plan.purchaseItemId === item.id)
      return itemPlans.length === 0 || itemPlans.some((plan) => plan.termId === payment.termId)
    })
  )
}
