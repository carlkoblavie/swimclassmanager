import type { HttpContext } from '@adonisjs/core/http'
import School from '#models/school'
import EnrollmentPlanCycleService from '#services/enrollment_plan_cycle_service'

/** "Move to next cycle": a plan bought mid-cycle starts in the next cycle instead. */
export default class EnrollmentPlanCyclesController {
  async update({ auth, response, params, session }: HttpContext) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const next = await new EnrollmentPlanCycleService().moveToNextCycle(school, Number(params.id))
    session.flash('success', `Plan moved to ${next.name}.`)
    return response.redirect().back()
  }
}
