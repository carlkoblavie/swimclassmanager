import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Enrollment from '#models/enrollment'
import EnrollmentStage from '#models/enrollment_stage'
import Membership from '#models/membership'
import School from '#models/school'
import { stageCatalog } from '#services/stage_catalog'
import SwimYear from '#models/swim_year'
import LearnerEnrolmentService from '#services/learner_enrolment_service'
import EnrollmentStageService from '#services/enrollment_stage_service'
import {
  currentCyclePlan,
  summarizePlans,
  type EnrollmentPlanSummary,
} from '#services/enrollment_plan_summary'
import EnrollmentException from '#exceptions/enrollment_exception'
import {
  advanceStageValidator,
  assignStagesValidator,
  clearStagesValidator,
  pauseEnrollmentValidator,
  placeLearnersValidator,
  resumeEnrollmentValidator,
  withdrawLearnerValidator,
} from '#validators/enrolment'
import { RoleName } from '#values/role'
import { EnrollmentStatus } from '#values/enrollment_status'

function formatCedis(minorUnits: number, currency = 'GHS'): string {
  return `${currency} ${(minorUnits / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

/** The enrolment's current plan (see `currentCyclePlan`) with its usage and warnings. */
function currentPlanFor(
  enrollment: Enrollment,
  summaries: Map<number, EnrollmentPlanSummary>
): {
  name: string
  price: string
  usage: EnrollmentPlanSummary['usage'] | null
  warnings: EnrollmentPlanSummary['warnings']
} | null {
  const match = currentCyclePlan(enrollment.plans ?? [], enrollment.termId)
  if (!match) {
    return null
  }
  const summary = summaries.get(match.id)
  return {
    name: match.plan.name,
    price: formatCedis(match.price, match.currency),
    usage: summary?.usage ?? null,
    warnings: summary?.warnings ?? [],
  }
}

const REASSIGN_ONLY_ADMINS =
  'This learner already has stages. Only an administrator can reassign them.'

/**
 * Stages are assigned once. After that only an administrator can change or remove them,
 * which is how a wrong assignment gets fixed.
 */
async function stagesLockedFor(schoolId: number, userId: number, enrollmentId: number) {
  const assigned = await EnrollmentStage.query().where('enrollmentId', enrollmentId).first()
  if (!assigned) return false
  const membership = await Membership.query()
    .where('schoolId', schoolId)
    .where('userId', userId)
    .preload('roles')
    .first()
  return !membership?.roles.some((role) => role.name === RoleName.ADMINISTRATOR)
}

export default class EnrolmentsController {
  async index({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const swimYears = await SwimYear.query()
      .where('schoolId', school.id)
      .where('endsOn', '>=', DateTime.now().toISODate()!)
      .preload('terms', (termsQuery) => termsQuery.orderBy('position'))
      .orderBy('startsOn')
    const swimYear = swimYears.find((year) => year.status === 'current') ?? swimYears[0] ?? null
    const membership = await Membership.query()
      .where('schoolId', school.id)
      .where('userId', user.id)
      .preload('roles')
      .first()
    const isInstructor = membership?.roles.some(
      (role) => role.name === RoleName.TEACHER || role.name === RoleName.ASSISTANT_COACH
    )

    if (!swimYear) {
      return inertia.render('enrolment/index', {
        schoolName: school.name,
        swimYear: null,
        learners: [],
      })
    }

    // Every signup for this swim year, regardless of payment. Instructors see
    // only learners whose current/assigned stages they staff.
    const enrollmentsQuery = Enrollment.query()
      .where('schoolId', school.id)
      .where('swimYearId', swimYear.id)
      // Withdrawn (offboarded) learners leave the list; Undo offboarding brings them back.
      .whereNotIn('status', [EnrollmentStatus.CANCELLED, EnrollmentStatus.WITHDRAWN])
      .preload('learner', (learnerQuery) => learnerQuery.preload('signup'))
      .preload('level', (levelQuery) =>
        levelQuery.preload('stages', (stagesQuery) => stagesQuery.orderBy('position'))
      )
      .preload('enrollmentStages', (stageQuery) =>
        stageQuery.preload('levelStage', (ls) => ls.preload('level')).orderBy('position')
      )
      .preload('plans', (plansQuery) => plansQuery.preload('plan').orderBy('id', 'desc'))
      // Newest enrolments first; id breaks ties between learners imported together.
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')

    if (isInstructor && membership) {
      enrollmentsQuery.whereHas('enrollmentStages', (stageQuery) => {
        stageQuery.whereExists((existsQuery) => {
          existsQuery
            .from('stage_instructors')
            .whereColumn('stage_instructors.level_stage_id', 'enrollment_stages.level_stage_id')
            .where('stage_instructors.school_id', school.id)
            .where('stage_instructors.membership_id', membership.id)
        })
      })
    }

    const enrollments = await enrollmentsQuery
    const planSummaries = await summarizePlans(
      school.id,
      enrollments.flatMap((enrollment) => {
        const current = currentCyclePlan(enrollment.plans ?? [], enrollment.termId)
        return current ? [current.id] : []
      })
    )

    return inertia.render('enrolment/index', {
      schoolName: school.name,
      swimYear: { id: swimYear.id, name: swimYear.name },
      catalog: await stageCatalog(school),
      learners: enrollments.map((enrollment) => ({
        id: enrollment.learnerId,
        enrollmentId: enrollment.id,
        name: `${enrollment.learner.firstName} ${enrollment.learner.lastName}`,
        initials:
          `${enrollment.learner.firstName[0] ?? ''}${enrollment.learner.lastName[0] ?? ''}`.toUpperCase(),
        age: enrollment.learner.age,
        guardianName: enrollment.learner.signup?.contactName ?? 'Adult learner',
        // The level the learner signed up for.
        signupLevel: { id: enrollment.levelId, name: enrollment.level.name },
        plan: currentPlanFor(enrollment, planSummaries),
        stages: enrollment.enrollmentStages.map((stage) => ({
          levelStageId: stage.levelStageId,
          name: stage.levelStage?.name ?? 'Stage',
          levelId: stage.levelStage?.levelId ?? null,
          levelName: stage.levelStage?.level?.name ?? null,
          position: stage.position,
          status: stage.status,
        })),
        paused: enrollment.pausedAt
          ? {
              reason: enrollment.pauseReason,
              resumeOn: enrollment.resumeOn?.toISODate() ?? null,
            }
          : null,
      })),
    })
  }

  @inject()
  async place(
    { auth, request, response, session }: HttpContext,
    enrolment: LearnerEnrolmentService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const payload = await request.validateUsing(placeLearnersValidator)
    const count = await enrolment.placeLearners(school, payload)

    session.flash('success', `${count} ${count === 1 ? 'learner' : 'learners'} placed in class.`)
    return response.redirect().toRoute('enrolment.index')
  }

  @inject()
  async withdraw(
    { auth, request, response, session }: HttpContext,
    enrolment: LearnerEnrolmentService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const payload = await request.validateUsing(withdrawLearnerValidator)
    await enrolment.withdrawFromClass(school, payload)

    session.flash('success', 'Learner withdrawn from class.')
    return response.redirect().toRoute('enrolment.index')
  }

  /**
   * Pause a learner's enrolment: they keep their plan, stages, credits and anything they owe,
   * but leave registers and the Dashboard until an administrator resumes them.
   */
  async pause({ auth, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(pauseEnrollmentValidator)
    const enrollment = await Enrollment.query()
      .where('id', payload.enrollmentId)
      .where('schoolId', user.activeSchoolId!)
      .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
      .firstOrFail()
    const resumeOn = payload.resumeOn ? DateTime.fromISO(payload.resumeOn) : null
    if (resumeOn && (!resumeOn.isValid || resumeOn < DateTime.now().startOf('day'))) {
      session.flash('error', 'Choose a return date from today onwards.')
      return response.redirect().back()
    }
    await enrollment
      .merge({
        pausedAt: enrollment.pausedAt ?? DateTime.now(),
        pauseReason: payload.reason?.trim() || null,
        resumeOn,
      })
      .save()
    session.flash('success', 'Enrolment paused.')
    return response.redirect().back()
  }

  async resume({ auth, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(resumeEnrollmentValidator)
    const enrollment = await Enrollment.query()
      .where('id', payload.enrollmentId)
      .where('schoolId', user.activeSchoolId!)
      .firstOrFail()
    await enrollment.merge({ pausedAt: null, pauseReason: null, resumeOn: null }).save()
    session.flash('success', 'Enrolment resumed.')
    return response.redirect().back()
  }

  /** Assign a learner's enrollment to one or more stages of their level. */
  @inject()
  async assignStages(
    { auth, request, response, session }: HttpContext,
    stages: EnrollmentStageService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const payload = await request.validateUsing(assignStagesValidator)
    if (await stagesLockedFor(school.id, user.id, payload.enrollmentId)) {
      session.flash('error', REASSIGN_ONLY_ADMINS)
      return response.redirect().back()
    }

    try {
      await stages.assignStages(school, payload)
      session.flash('success', 'Stages assigned.')
    } catch (error) {
      if (error instanceof EnrollmentException) {
        session.flash('error', error.message)
        return response.redirect().back()
      }
      throw error
    }
    return response.redirect().back()
  }

  /** Remove all of a learner's stage assignments (undo). */
  @inject()
  async removeStages(
    { auth, request, response, session }: HttpContext,
    stages: EnrollmentStageService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const payload = await request.validateUsing(clearStagesValidator)
    if (await stagesLockedFor(school.id, user.id, payload.enrollmentId)) {
      session.flash('error', REASSIGN_ONLY_ADMINS)
      return response.redirect().back()
    }

    try {
      await stages.clearStages(school, payload.enrollmentId)
      session.flash('success', 'Stage assignment removed.')
    } catch (error) {
      if (error instanceof EnrollmentException) {
        session.flash('error', error.message)
        return response.redirect().back()
      }
      throw error
    }
    return response.redirect().back()
  }

  /** Mark the learner's current stage complete and advance to the next. */
  @inject()
  async advanceStage(
    { auth, request, response, session }: HttpContext,
    stages: EnrollmentStageService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)
    const payload = await request.validateUsing(advanceStageValidator)

    try {
      await stages.advanceStage(school, payload)
      session.flash('success', 'Stage completed.')
    } catch (error) {
      if (error instanceof EnrollmentException) {
        session.flash('error', error.message)
        return response.redirect().back()
      }
      throw error
    }
    return response.redirect().back()
  }
}
