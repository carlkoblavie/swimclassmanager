import db from '@adonisjs/lucid/services/db'
import PlanAllowanceException from '#exceptions/plan_allowance_exception'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import type School from '#models/school'
import type Term from '#models/term'
import { nextCycle } from '#services/school_cycles'

/**
 * Moves a plan bought mid-cycle to the next cycle of the swim year, with its payment, instead of
 * scheduling make-up lessons. Refused when the child already has a plan for that cycle, is
 * already scheduled on lessons in the plan's cycle, or the plan is in the year's last cycle.
 */
export default class EnrollmentPlanCycleService {
  async moveToNextCycle(school: School, enrollmentPlanId: number): Promise<Term> {
    return db.transaction(async (trx) => {
      const plan = await EnrollmentPlan.query({ client: trx })
        .where('id', enrollmentPlanId)
        .whereHas('enrollment', (query) => query.where('schoolId', school.id))
        .preload('term')
        .firstOrFail()
      const enrollment = await Enrollment.findOrFail(plan.enrollmentId, { client: trx })

      const next = await nextCycle(school.id, plan.term, trx)
      if (!next || next.swimYearId !== plan.term.swimYearId) {
        throw new PlanAllowanceException(
          `${plan.term.name} is the last cycle of the swim year, so this plan can't move on.`
        )
      }
      const taken = await EnrollmentPlan.query({ client: trx })
        .where('enrollmentId', plan.enrollmentId)
        .where('termId', next.id)
        .first()
      if (taken) {
        throw new PlanAllowanceException(`This child already has a plan for ${next.name}.`)
      }
      const scheduled = await trx
        .from('enrollment_lessons')
        .join('class_lessons', 'class_lessons.id', 'enrollment_lessons.class_lesson_id')
        .where('enrollment_lessons.enrollment_id', plan.enrollmentId)
        .where('class_lessons.term_id', plan.termId)
        .count('* as total')
        .first()
      if (Number(scheduled?.total ?? 0) > 0) {
        throw new PlanAllowanceException(
          `This child is scheduled on lessons in ${plan.term.name}. Take them off those lessons first.`
        )
      }

      await trx
        .from('term_payments')
        .where('enrollment_id', plan.enrollmentId)
        .where('term_id', plan.termId)
        .update({ term_id: next.id })
      if (enrollment.termId === plan.termId) {
        enrollment.useTransaction(trx)
        enrollment.termId = next.id
        await enrollment.save()
      }
      plan.useTransaction(trx)
      plan.termId = next.id
      await plan.save()
      return next
    })
  }
}
