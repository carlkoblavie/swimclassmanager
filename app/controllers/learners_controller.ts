import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Learner from '#models/learner'
import School from '#models/school'
import { stageCatalog } from '#services/stage_catalog'
import LearnerProfileTransformer from '#transformers/learner_profile_transformer'
import StageInstructorService from '#services/stage_instructor_service'
import { summarizePlans } from '#services/enrollment_plan_summary'
import { ClassInstructorRole } from '#values/class_instructor_role'
import LearnerEnrolmentService from '#services/learner_enrolment_service'
import { offboardLearnerValidator, updateLearnerValidator } from '#validators/signup'

export default class LearnersController {
  async show({ auth, inertia, params }: HttpContext) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const learner = await Learner.query()
      .where('id', params.id)
      .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', schoolId))
      .preload('signup')
      .preload('enrollments', (enrollmentQuery) =>
        enrollmentQuery
          .where('schoolId', schoolId)
          .preload('level', (levelQuery) => levelQuery.preload('program'))
          .preload('term', (termQuery) => termQuery.preload('swimYear'))
          .preload('termPayments', (paymentQuery) => paymentQuery.preload('term'))
          .preload('plans', (plansQuery) => plansQuery.preload('plan').orderBy('id', 'desc'))
          .preload('lessons', (lessonQuery) => lessonQuery.orderBy('date'))
          .preload('swimmingClass', (classQuery) =>
            classQuery.preload('levelStage', (stageQuery) => stageQuery.preload('skills'))
          )
          .preload('enrollmentStages', (stageQuery) =>
            stageQuery.preload('levelStage', (ls) => ls.preload('level')).orderBy('position')
          )
          .orderBy('createdAt', 'desc')
      )
      .firstOrFail()

    // Instructors follow the stage: find the lead + assistants of the learner's
    // current stage (or first assigned) for this school.
    const currentEnrollment =
      learner.enrollments.find((enrollment) => enrollment.status === 'active') ??
      learner.enrollments[0]
    const stageRows = currentEnrollment?.enrollmentStages ?? []
    const currentStage =
      stageRows.find((stage) => stage.status === 'current') ?? stageRows[0] ?? null

    const stageInstructors = { lead: null as string | null, assistants: [] as string[] }
    if (currentStage) {
      const map = await new StageInstructorService().mapForSchool(schoolId, [
        currentStage.levelStageId,
      ])
      const instructors = map.get(currentStage.levelStageId) ?? []
      stageInstructors.lead =
        instructors.find((instructor) => instructor.role === ClassInstructorRole.LEAD)?.label ??
        null
      stageInstructors.assistants = instructors
        .filter((instructor) => instructor.role !== ClassInstructorRole.LEAD)
        .map((instructor) => instructor.label)
    }

    const planSummaries = await summarizePlans(
      schoolId,
      (currentEnrollment?.plans ?? []).map((plan) => plan.id)
    )

    const school = await School.findOrFail(schoolId)
    return inertia.render('learners/show', {
      profile: LearnerProfileTransformer.transform(learner, stageInstructors, planSummaries),
      catalog: await stageCatalog(school),
    })
  }

  /** Corrects a learner's details from the sign-up drawer. */
  async update({ auth, params, request, response, session }: HttpContext) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const learner = await Learner.query()
      .where('id', params.id)
      .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', schoolId))
      .firstOrFail()
    const { dateOfBirth, relation, swimmingExperience, ...details } =
      await request.validateUsing(updateLearnerValidator)

    learner.merge({
      ...details,
      relation: relation ?? null,
      swimmingExperience: swimmingExperience ?? null,
      ...(dateOfBirth ? { dateOfBirth } : {}),
    })
    await learner.save()

    session.flash('success', `Saved ${learner.firstName} ${learner.lastName}'s details.`)
    return response.redirect().back()
  }

  /** Offboards a learner who is leaving the school, from the sign-up drawer. */
  @inject()
  async offboard(
    { auth, params, request, response, session }: HttpContext,
    enrolment: LearnerEnrolmentService
  ) {
    const { reason } = await request.validateUsing(offboardLearnerValidator)
    const learner = await enrolment.offboard(
      auth.getUserOrFail().activeSchoolId!,
      Number(params.id),
      reason || null
    )

    session.flash('success', `Offboarded ${learner.firstName} ${learner.lastName}.`)
    return response.redirect().back()
  }

  /** Brings back a learner who was offboarded by mistake. */
  @inject()
  async undoOffboarding(
    { auth, params, response, session }: HttpContext,
    enrolment: LearnerEnrolmentService
  ) {
    const learner = await enrolment.undoOffboarding(
      auth.getUserOrFail().activeSchoolId!,
      Number(params.id)
    )

    session.flash('success', `${learner.firstName} ${learner.lastName} is back.`)
    return response.redirect().back()
  }
}
