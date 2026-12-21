import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import PlanAllowanceException from '#exceptions/plan_allowance_exception'
import ClassLesson from '#models/class_lesson'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import { AttendanceStatus } from '#values/attendance_status'

/** How much of a cycle's plan a child has used. Every scheduled lesson counts, attended or missed. */
export type PlanUsage = {
  enrollmentPlanId: number
  termId: number
  allowed: number
  /** Lessons the child is scheduled on in the plan's cycle. */
  used: number
  /** Of those, marked present or late. */
  attended: number
  /** Of those, marked absent. */
  missed: number
  left: number
}

/** "1 lesson" / "3 lessons". */
export function lessonCount(count: number): string {
  return `${count} ${count === 1 ? 'lesson' : 'lessons'}`
}

/**
 * A plan's usage is the lessons the child is scheduled on (`enrollment_lessons`) in that plan's
 * cycle (`class_lessons.term_id`). Scheduling past it is refused.
 */
export default class PlanUsageService {
  async usage(enrollmentPlanId: number, client?: TransactionClientContract): Promise<PlanUsage> {
    const usages = await this.usages([enrollmentPlanId], client)
    const usage = usages.get(enrollmentPlanId)
    if (!usage) {
      throw new PlanAllowanceException('This plan does not exist.')
    }
    return usage
  }

  /** Usage of several enrolment plans at once, keyed by enrolment plan id. */
  async usages(
    enrollmentPlanIds: number[],
    client?: TransactionClientContract
  ): Promise<Map<number, PlanUsage>> {
    const usages = new Map<number, PlanUsage>()
    if (enrollmentPlanIds.length === 0) {
      return usages
    }
    const rows = await (client ?? db)
      .from('enrollment_plans as ep')
      .join('enrollments as e', 'e.id', 'ep.enrollment_id')
      .leftJoin('enrollment_lessons as el', 'el.enrollment_id', 'ep.enrollment_id')
      .leftJoin('class_lessons as cl', (join) =>
        join.on('cl.id', 'el.class_lesson_id').andOn('cl.term_id', 'ep.term_id')
      )
      .leftJoin('lesson_attendances as la', (join) =>
        join.on('la.class_lesson_id', 'cl.id').andOn('la.learner_id', 'e.learner_id')
      )
      .whereIn('ep.id', [...new Set(enrollmentPlanIds)])
      .groupBy('ep.id', 'ep.term_id', 'ep.lessons_allowed')
      .select('ep.id', 'ep.term_id', 'ep.lessons_allowed')
      .count('cl.id as used')
      .select(
        db.raw('SUM(CASE WHEN la.status IN (?, ?) THEN 1 ELSE 0 END) as attended', [
          AttendanceStatus.PRESENT,
          AttendanceStatus.LATE,
        ]),
        db.raw('SUM(CASE WHEN la.status = ? THEN 1 ELSE 0 END) as missed', [
          AttendanceStatus.ABSENT,
        ])
      )

    for (const row of rows) {
      const allowed = Number(row.lessons_allowed)
      const used = Number(row.used ?? 0)
      usages.set(Number(row.id), {
        enrollmentPlanId: Number(row.id),
        termId: Number(row.term_id),
        allowed,
        used,
        attended: Number(row.attended ?? 0),
        missed: Number(row.missed ?? 0),
        left: Math.max(allowed - used, 0),
      })
    }
    return usages
  }

  /**
   * Refuse, before anything is written, to schedule the child onto lessons their plans don't
   * cover: a lesson in a cycle they have no plan for, or more new lessons in a cycle than the
   * plan has left. Lessons they are already on are ignored.
   */
  async assertCanSchedule(
    enrollmentId: number,
    lessonIds: number[],
    client?: TransactionClientContract
  ): Promise<void> {
    const query = client ? { client } : {}
    const enrollment = await Enrollment.query(query)
      .where('id', enrollmentId)
      .preload('learner')
      .firstOrFail()
    const childName = `${enrollment.learner.firstName} ${enrollment.learner.lastName}`

    const bookedRows = await (client ?? db)
      .from('enrollment_lessons')
      .where('enrollment_id', enrollmentId)
      .whereIn('class_lesson_id', lessonIds)
      .select('class_lesson_id')
    const booked = new Set(bookedRows.map((row) => Number(row.class_lesson_id)))
    const lessons = await ClassLesson.query(query)
      .whereIn(
        'id',
        lessonIds.filter((id) => !booked.has(id))
      )
      .preload('term')

    const newByTerm = new Map<number, ClassLesson[]>()
    for (const lesson of lessons) {
      if (!lesson.termId) {
        throw new PlanAllowanceException(
          `The lesson on ${lesson.date.toFormat('d LLL yyyy')} has no cycle, so no plan covers it.`
        )
      }
      newByTerm.set(lesson.termId, [...(newByTerm.get(lesson.termId) ?? []), lesson])
    }
    if (newByTerm.size === 0) {
      return
    }

    const plans = await EnrollmentPlan.query(query)
      .where('enrollmentId', enrollmentId)
      .whereIn('termId', [...newByTerm.keys()])
    const usages = await this.usages(
      plans.map((plan) => plan.id),
      client
    )
    for (const [termId, termLessons] of newByTerm) {
      const cycleName = termLessons[0].term.name
      const plan = plans.find((candidate) => candidate.termId === termId)
      if (!plan) {
        throw new PlanAllowanceException(
          `${childName} has no plan for ${cycleName}. Add one before scheduling their lessons.`
        )
      }
      const { left } = usages.get(plan.id)!
      if (termLessons.length > left) {
        throw new PlanAllowanceException(
          termLessons.length === 1
            ? `${childName} has ${lessonCount(left)} left on this plan for ${cycleName}.`
            : `${childName} has ${lessonCount(left)} left on this plan for ${cycleName}, so these ${termLessons.length} lessons can't be scheduled.`
        )
      }
    }
  }
}
