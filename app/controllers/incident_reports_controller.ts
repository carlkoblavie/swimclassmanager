import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import IncidentReport from '#models/incident_report'
import Learner from '#models/learner'
import Membership from '#models/membership'
import { instructorStageIds, viewerOf } from '#services/learner_progress_service'
import { storeIncidentValidator } from '#validators/learner_progress'

export default class IncidentReportsController {
  /**
   * Records what happened at a lesson. Teachers and assistant coaches may only report on lessons
   * of the stages they teach; the learner, if any, must be enrolled at the school.
   */
  async store({ auth, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const payload = await request.validateUsing(storeIncidentValidator)
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .preload('roles')
      .firstOrFail()
    const lesson = await ClassLesson.query()
      .where('id', payload.lessonId)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .preload('swimmingClass')
      .firstOrFail()
    if (viewerOf(membership).ownOnly) {
      const own = await instructorStageIds(schoolId, membership.id)
      if (!own.includes(lesson.swimmingClass.levelStageId)) {
        session.flash('error', 'You can only report incidents at your own lessons.')
        return response.redirect().back()
      }
    }
    if (payload.learnerId) {
      await Learner.query()
        .where('id', payload.learnerId)
        .whereHas('enrollments', (enrollmentQuery) => enrollmentQuery.where('schoolId', schoolId))
        .firstOrFail()
    }

    await IncidentReport.create({
      schoolId,
      classLessonId: lesson.id,
      learnerId: payload.learnerId ?? null,
      kind: payload.kind,
      occurredTime: payload.occurredTime ?? null,
      whatHappened: payload.whatHappened,
      actionTaken: payload.actionTaken ?? null,
      parentInformed: payload.parentInformed ?? false,
      reportedByMembershipId: membership.id,
    })

    session.flash('success', 'Incident reported.')
    return response.redirect().back()
  }

  async review({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const report = await IncidentReport.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .firstOrFail()

    report.reviewedAt = DateTime.now()
    report.reviewedByMembershipId = membership.id
    await report.save()

    session.flash('success', 'Incident marked as reviewed.')
    return response.redirect().back()
  }
}
