import EnrollmentPlan from '#models/enrollment_plan'
import type Term from '#models/term'
import { planWarnings, type PlanWarning } from '#services/class_roster_service'
import PlanUsageService from '#services/plan_usage_service'
import { nextCycle } from '#services/school_cycles'

export type EnrollmentPlanSummary = {
  id: number
  termId: number
  cycleName: string
  name: string
  price: number
  currency: string
  usage: { allowed: number; used: number; attended: number; missed: number; left: number }
  warnings: PlanWarning[]
}

/**
 * The enrolment's plan for its own cycle (term), else its most recently created plan row
 * (when the enrolment has no term of its own yet). The one rule every screen showing "the
 * current plan" uses.
 */
export function currentCyclePlan<T extends { id: number; termId: number }>(
  plans: T[],
  termId: number | null | undefined
): T | null {
  return (
    plans.find((row) => row.termId === termId) ?? plans.toSorted((a, b) => b.id - a.id)[0] ?? null
  )
}

/**
 * Each enrolment plan's usage and warnings (running low, used up, no plan bought for the next
 * cycle in the cycle's last two weeks), keyed by enrolment plan id.
 */
export async function summarizePlans(
  schoolId: number,
  enrollmentPlanIds: number[]
): Promise<Map<number, EnrollmentPlanSummary>> {
  const summaries = new Map<number, EnrollmentPlanSummary>()
  if (enrollmentPlanIds.length === 0) {
    return summaries
  }
  const plans = await EnrollmentPlan.query()
    .whereIn('id', enrollmentPlanIds)
    .preload('plan')
    .preload('term')
  const usages = await new PlanUsageService().usages(plans.map((row) => row.id))

  const nextByTerm = new Map<number, Term | null>()
  for (const row of plans) {
    if (!nextByTerm.has(row.termId)) {
      nextByTerm.set(row.termId, await nextCycle(schoolId, row.term))
    }
  }
  const enrollmentIds = [...new Set(plans.map((row) => row.enrollmentId))]
  const siblings = await EnrollmentPlan.query()
    .whereIn('enrollmentId', enrollmentIds)
    .select('enrollmentId', 'termId')

  for (const row of plans) {
    const usage = usages.get(row.id)!
    const next = nextByTerm.get(row.termId) ?? null
    const hasNextPlan = next
      ? siblings.some(
          (sibling) => sibling.enrollmentId === row.enrollmentId && sibling.termId === next.id
        )
      : null
    summaries.set(row.id, {
      id: row.id,
      termId: row.termId,
      cycleName: row.term.name,
      name: row.plan.name,
      price: row.price,
      currency: row.currency,
      usage: {
        allowed: usage.allowed,
        used: usage.used,
        attended: usage.attended,
        missed: usage.missed,
        left: usage.left,
      },
      warnings: planWarnings(usage, row.term, hasNextPlan),
    })
  }
  return summaries
}
