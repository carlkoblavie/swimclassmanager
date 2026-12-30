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
   * of the stages they teach; the learners, if any, must be enrolled at the school.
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
    const learnerIds = payload.learnerIds ?? []
    const enrolled = learnerIds.length
      ? await Learner.query()
          .whereIn('id', learnerIds)
          .whereHas('enrollments', (enrollmentQuery) => enrollmentQuery.where('schoolId', schoolId))
      : []
    if (enrolled.length !== learnerIds.length) {
      session.flash('error', 'Choose learners enrolled at this school.')
      return response.redirect().back()
    }

    const report = await IncidentReport.create({
      schoolId,
      classLessonId: lesson.id,
      kind: payload.kind,
      occurredTime: payload.occurredTime ?? null,
      whatHappened: payload.whatHappened,
      actionTaken: payload.actionTaken ?? null,
      parentInformed: payload.parentInformed ?? false,
      reportedByMembershipId: membership.id,
    })
    await report.related('learners').attach(learnerIds)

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
