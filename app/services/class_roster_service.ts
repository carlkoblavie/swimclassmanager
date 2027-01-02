import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import type SwimmingClass from '#models/swimming_class'
import type Term from '#models/term'
import PlanUsageService, { type PlanUsage } from '#services/plan_usage_service'
import { nextCycle } from '#services/school_cycles'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'
import { EnrollmentStatus } from '#values/enrollment_status'

/** Days before a cycle ends when children without a plan for the next cycle are flagged. */
export const RENEWAL_WINDOW_DAYS = 14
/** A plan with this many lessons left, or fewer (but some), is running low. */
export const LOW_ALLOWANCE = 2

export type PlanWarning = 'low' | 'used_up' | 'no_plan' | 'no_next_plan'

export type RosterChild = {
  enrollmentId: number
  name: string
  plan: ({ name: string } & Omit<PlanUsage, 'enrollmentPlanId' | 'termId'>) | null
  /** This class's lessons in the cycle the child is scheduled on. */
  lessonIds: number[]
  warnings: PlanWarning[]
}

export type ClassRoster = {
  termName: string
  children: RosterChild[]
}

/**
 * The warnings for a plan in a cycle: running low or used up, or (in the cycle's last
 * `RENEWAL_WINDOW_DAYS` days) no plan bought for the next cycle.
 */
export function planWarnings(
  usage: Pick<PlanUsage, 'left'> | null,
  cycle: Pick<Term, 'endsOn'>,
  hasNextPlan: boolean | null,
  today = DateTime.now()
): PlanWarning[] {
  const warnings: PlanWarning[] = []
  if (!usage) {
    warnings.push('no_plan')
  } else if (usage.left === 0) {
    warnings.push('used_up')
  } else if (usage.left <= LOW_ALLOWANCE) {
    warnings.push('low')
  }
  const daysLeft = cycle.endsOn.startOf('day').diff(today.startOf('day'), 'days').days
  if (hasNextPlan === false && daysLeft >= 0 && daysLeft <= RENEWAL_WINDOW_DAYS) {
    warnings.push('no_next_plan')
  }
  return warnings
}

/**
 * A class's roster for one cycle: the children on the class's stage, and anyone scheduled on
 * its lessons in the cycle, with their plan's usage and warnings.
 */
export default class ClassRosterService {
  protected usage = new PlanUsageService()

  async forClass(swimmingClass: SwimmingClass, term: Term): Promise<ClassRoster> {
    const lessons = await ClassLesson.query()
      .where('swimmingClassId', swimmingClass.id)
      .where('termId', term.id)
      .orderBy('date')
    const lessonIds = lessons.map((lesson) => lesson.id)

    const levelChildren = await Enrollment.query()
      .where('schoolId', swimmingClass.schoolId)
      .where('levelId', swimmingClass.levelId)
      .where('swimYearId', term.swimYearId)
      .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
      // Paused learners are off the class list until they resume.
      .whereNull('pausedAt')
      .preload('learner')
      .preload('enrollmentStages')
      .preload('lessons', (query) => query.whereIn('class_lessons.id', lessonIds))
    const onRoster = levelChildren.filter(
      (enrollment) =>
        enrollment.lessons.length > 0 ||
        enrollment.enrollmentStages.some(
          (stage) =>
            stage.levelStageId === swimmingClass.levelStageId &&
            stage.status === EnrollmentStageStatus.CURRENT
        )
    )

    const next = await nextCycle(swimmingClass.schoolId, term)
    const plans = await EnrollmentPlan.query()
      .whereIn(
        'enrollmentId',
        levelChildren.map((enrollment) => enrollment.id)
      )
      .whereIn('termId', next ? [term.id, next.id] : [term.id])
      .preload('plan')
    const thisCycle = plans.filter((plan) => plan.termId === term.id)
    const usages = await this.usage.usages(thisCycle.map((plan) => plan.id))

    const name = (enrollment: Enrollment) =>
      `${enrollment.learner.firstName} ${enrollment.learner.lastName}`
    const children = onRoster
      .map((enrollment): RosterChild => {
        const plan = thisCycle.find((candidate) => candidate.enrollmentId === enrollment.id)
        const usage = plan ? usages.get(plan.id)! : null
        const hasNextPlan = next
          ? plans.some(
              (candidate) =>
                candidate.enrollmentId === enrollment.id && candidate.termId === next.id
            )
          : null
        return {
          enrollmentId: enrollment.id,
          name: name(enrollment),
          plan:
            plan && usage
              ? {
                  name: plan.plan.name,
                  allowed: usage.allowed,
                  used: usage.used,
                  attended: usage.attended,
                  missed: usage.missed,
                  left: usage.left,
                }
              : null,
          lessonIds: enrollment.lessons.map((lesson) => lesson.id),
          warnings: planWarnings(usage, term, hasNextPlan),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))

    return { termName: term.name, children }
  }
}
