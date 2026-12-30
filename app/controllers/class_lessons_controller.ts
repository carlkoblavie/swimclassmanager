import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import SwimmingClass from '#models/swimming_class'
import ClassSeriesAuthoringService from '#services/class_series_authoring_service'
import Membership from '#models/membership'
import StageInstructor from '#models/stage_instructor'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'
import { LessonPlanReviewAction, LessonPlanStatus } from '#values/lesson_plan_status'
import { permissions } from '#start/permissions'
import { appUrl } from '#config/app'
import LessonReviewRequestMail from '#mails/lesson_review_request'
import mail from '@adonisjs/mail/services/main'
import LessonActivity from '#models/lesson_activity'

/**
 * True when the user may manage (generate/plan/remove) lessons for a class:
 * managers always, instructors only when they lead the class's stage.
 */
async function canManageStageLessons(
  schoolId: number,
  userId: number,
  levelStageId: number
): Promise<boolean> {
  const membership = await Membership.query()
    .where('schoolId', schoolId)
    .where('userId', userId)
    .preload('roles')
    .first()
  const isInstructor = membership?.roles.some(
    (role) => role.name === RoleName.TEACHER || role.name === RoleName.ASSISTANT_COACH
  )
  if (!isInstructor || !membership) {
    return true
  }
  const lead = await StageInstructor.query()
    .where('schoolId', schoolId)
    .where('levelStageId', levelStageId)
    .where('membershipId', membership.id)
    .where('role', ClassInstructorRole.LEAD)
    .first()
  return Boolean(lead)
}
import {
  copyLessonActivitiesValidator,
  storeClassLessonValidator,
  updateLessonActivitiesValidator,
  updateLessonPlanValidator,
  sendBackLessonPlanValidator,
  saveLessonDebriefValidator,
} from '#validators/swimming_class'
import { instructorStageIds, viewerOf } from '#services/learner_progress_service'

async function activeMembership(schoolId: number, userId: number) {
  return Membership.query()
    .where('schoolId', schoolId)
    .where('userId', userId)
    .whereNull('disabledAt')
    .preload('user')
    .firstOrFail()
}

/**
 * An edit by someone who can't approve plans turns the plan back into a draft, so a reviewer sees
 * the change before the lesson is taught. Reviewers' own edits keep the plan's status.
 */
async function reopenPlan(lesson: ClassLesson, schoolId: number, userId: number) {
  const membership = await activeMembership(schoolId, userId)
  const access = await permissions.createAccessFor(membership)
  if (access.allows('lesson.review') || lesson.planStatus === LessonPlanStatus.DRAFT) {
    return
  }
  lesson.planStatus = LessonPlanStatus.DRAFT
  await lesson.save()
  await logReview(lesson, membership.id, LessonPlanReviewAction.REOPENED)
}

/** Adds a step to the plan's review log. */
function logReview(
  lesson: ClassLesson,
  membershipId: number,
  action: LessonPlanReviewAction,
  note: string | null = null
) {
  return lesson.related('planReviews').create({ membershipId, action, note })
}

async function lessonForUser(lessonId: number, schoolId: number, userId: number) {
  const membership = await Membership.query()
    .where('schoolId', schoolId)
    .where('userId', userId)
    .preload('roles')
    .first()
  const isInstructor = membership?.roles.some(
    (role) => role.name === RoleName.TEACHER || role.name === RoleName.ASSISTANT_COACH
  )

  const query = ClassLesson.query()
    .where('id', lessonId)
    .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
  // Only the LEAD instructor of a stage may edit its lessons; supporting
  // instructors are read-only. Managers (non-instructors) bypass this.
  if (isInstructor && membership) {
    query.whereHas('swimmingClass', (classQuery) =>
      classQuery.whereExists((existsQuery) => {
        existsQuery
          .from('stage_instructors')
          .whereColumn('stage_instructors.level_stage_id', 'swimming_classes.level_stage_id')
          .where('stage_instructors.school_id', schoolId)
          .where('stage_instructors.membership_id', membership.id)
          .where('stage_instructors.role', ClassInstructorRole.LEAD)
      })
    )
  }

  return query.firstOrFail()
}

/** Today's and past lessons have been taught: their plan is fixed. */
function isTaught(lesson: ClassLesson) {
  return lesson.date.toISODate()! <= DateTime.now().toISODate()!
}

const TAUGHT_MESSAGE = 'Lessons that have already been taught can’t be planned.'

function lessonInSchool(lessonId: number, schoolId: number) {
  return ClassLesson.query()
    .where('id', lessonId)
    .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
    .firstOrFail()
}

/** Who gets the review email: the school's head coaches, else its administrators. */
async function planReviewers(schoolId: number, submitterMembershipId: number) {
  for (const roleName of [RoleName.HEAD_COACH, RoleName.ADMINISTRATOR]) {
    const members = await Membership.query()
      .where('schoolId', schoolId)
      .whereNull('disabledAt')
      .whereNot('id', submitterMembershipId)
      .whereHas('roles', (roleQuery) => roleQuery.where('name', roleName))
      .preload('user')
    if (members.length > 0) {
      return members
    }
  }
  return []
}

export default class ClassLessonsController {
  /**
   * Plan a dated lesson for a class
   */
  @inject()
  async store(
    { auth, request, response, params, session }: HttpContext,
    authoring: ClassSeriesAuthoringService
  ) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const swimmingClass = await SwimmingClass.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()

    if (!(await canManageStageLessons(schoolId, user.id, swimmingClass.levelStageId))) {
      session.flash('error', 'Only the lead instructor for this stage can plan its lessons.')
      return response.redirect().back()
    }

    const payload = await request.validateUsing(storeClassLessonValidator)
    const lesson = await authoring.planLesson(swimmingClass, payload)

    session.flash('success', 'Lesson planned.')
    return response
      .redirect()
      .toRoute('swimming_classes.show', { id: swimmingClass.id }, { qs: { lessonId: lesson.id } })
  }

  /**
   * Update a lesson's activities and notes
   */
  @inject()
  async update(
    { auth, request, response, params, session }: HttpContext,
    authoring: ClassSeriesAuthoringService
  ) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const lesson = await lessonForUser(params.id, schoolId, auth.getUserOrFail().id)
    if (isTaught(lesson)) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }

    const payload = await request.validateUsing(storeClassLessonValidator)
    await authoring.updateLesson(lesson, payload)
    await reopenPlan(lesson, schoolId, auth.getUserOrFail().id)

    session.flash('success', 'Lesson updated.')
    return response.redirect().toRoute(
      'swimming_classes.show',
      { id: lesson.swimmingClassId },
      {
        qs: { lessonId: lesson.id },
      }
    )
  }

  /** Update only the activity plan, without changing lesson details. */
  @inject()
  async updateActivities(
    { auth, request, response, params, session }: HttpContext,
    authoring: ClassSeriesAuthoringService
  ) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const lesson = await lessonForUser(params.id, schoolId, auth.getUserOrFail().id)
    if (isTaught(lesson)) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }

    const payload = await request.validateUsing(updateLessonActivitiesValidator)
    await authoring.updateLessonActivities(lesson, payload)
    await reopenPlan(lesson, schoolId, auth.getUserOrFail().id)

    session.flash('success', 'Lesson activities updated.')
    return response.redirect().toRoute(
      'swimming_classes.show',
      { id: lesson.swimmingClassId },
      {
        qs: { lessonId: lesson.id },
      }
    )
  }

  /** Copy one lesson's activities into selected empty lessons in the same stage. */
  @inject()
  async copyActivities(
    { auth, request, response, params, session }: HttpContext,
    authoring: ClassSeriesAuthoringService
  ) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const sourceLesson = await lessonForUser(params.id, schoolId, auth.getUserOrFail().id)

    const payload = await request.validateUsing(copyLessonActivitiesValidator)
    const taughtTarget = await ClassLesson.query()
      .whereIn('id', payload.targetLessonIds)
      .where('date', '<=', DateTime.now().toISODate()!)
      .first()
    if (taughtTarget) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }
    const copiedCount = await authoring.copyLessonActivities(sourceLesson, payload.targetLessonIds)

    session.flash(
      'success',
      `Activities copied into ${copiedCount} ${copiedCount === 1 ? 'lesson' : 'lessons'}.`
    )
    return response.redirect().back()
  }

  /** Update one lesson's plan: date/time, objectives, and skills. */
  @inject()
  async updatePlan(
    { auth, request, response, params, session }: HttpContext,
    authoring: ClassSeriesAuthoringService
  ) {
    const schoolId = auth.getUserOrFail().activeSchoolId!
    const lesson = await lessonForUser(params.id, schoolId, auth.getUserOrFail().id)
    if (isTaught(lesson)) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }

    const payload = await request.validateUsing(updateLessonPlanValidator)
    await authoring.updateLessonPlan(lesson, payload)
    await reopenPlan(lesson, schoolId, auth.getUserOrFail().id)

    session.flash('success', 'Lesson updated.')
    return response.redirect().toPath(`/classes/${lesson.swimmingClassId}?lessonId=${lesson.id}`)
  }

  /**
   * The lesson's instructor submits its plan for review. Head coaches are emailed a link to the
   * draft; a school without a head coach emails its administrators instead.
   */
  async submitPlan({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const lesson = await lessonForUser(params.id, schoolId, user.id)
    if (isTaught(lesson)) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }
    const activities = await LessonActivity.query().where('classLessonId', lesson.id).first()
    if (!activities) {
      session.flash('error', 'Add activities to the plan before submitting it for review.')
      return response.redirect().back()
    }
    if (lesson.planStatus !== LessonPlanStatus.DRAFT) {
      return response.redirect().back()
    }

    const submitter = await activeMembership(schoolId, user.id)
    lesson.merge({
      planStatus: LessonPlanStatus.SUBMITTED,
      planSubmittedAt: DateTime.now(),
      planSubmittedByMembershipId: submitter.id,
      planReviewNote: null,
    })
    await lesson.save()
    await logReview(lesson, submitter.id, LessonPlanReviewAction.SUBMITTED)

    const reviewers = await planReviewers(schoolId, submitter.id)
    await lesson.load('swimmingClass', (classQuery) => classQuery.preload('school'))
    const swimmingClass = lesson.swimmingClass
    const label = `${swimmingClass.name} · ${lesson.date.toFormat('ccc d LLL yyyy')}`
    const url = `${appUrl}/classes/${swimmingClass.id}?lessonId=${lesson.id}`
    for (const reviewer of reviewers) {
      await mail.sendLater(
        new LessonReviewRequestMail(
          reviewer.user.email,
          swimmingClass.school.name,
          submitter.user.fullName || submitter.user.email,
          label,
          url
        )
      )
    }

    session.flash('success', 'Lesson plan submitted for review.')
    return response.redirect().back()
  }

  /** A head coach or administrator approves a lesson plan. */
  async approvePlan({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const lesson = await lessonInSchool(params.id, schoolId)
    if (isTaught(lesson)) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }
    const reviewer = await activeMembership(schoolId, user.id)
    lesson.merge({
      planStatus: LessonPlanStatus.APPROVED,
      planReviewedAt: DateTime.now(),
      planReviewedByMembershipId: reviewer.id,
      planReviewNote: null,
    })
    await lesson.save()
    await logReview(lesson, reviewer.id, LessonPlanReviewAction.APPROVED)

    session.flash('success', 'Lesson plan approved.')
    return response.redirect().back()
  }

  /** A reviewer sends a submitted plan back to its instructor as a draft, with an optional note. */
  async sendBackPlan({ auth, params, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const lesson = await lessonInSchool(params.id, schoolId)
    if (isTaught(lesson)) {
      session.flash('error', TAUGHT_MESSAGE)
      return response.redirect().back()
    }
    const { note } = await request.validateUsing(sendBackLessonPlanValidator)
    const reviewer = await activeMembership(schoolId, user.id)
    lesson.merge({
      planStatus: LessonPlanStatus.DRAFT,
      planReviewedAt: DateTime.now(),
      planReviewedByMembershipId: reviewer.id,
      planReviewNote: note ?? null,
    })
    await lesson.save()
    await logReview(lesson, reviewer.id, LessonPlanReviewAction.SENT_BACK, note ?? null)

    session.flash('success', 'Lesson plan sent back to the instructor.')
    return response.redirect().back()
  }

  /**
   * The instructor's comment on how a taught lesson went: the good, the bad and the ugly.
   * Teachers and assistant coaches only debrief lessons of the stages they teach.
   */
  async saveDebrief({ auth, params, request, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const lesson = await ClassLesson.query()
      .where('id', params.id)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .preload('swimmingClass')
      .firstOrFail()
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .preload('roles')
      .firstOrFail()
    if (viewerOf(membership).ownOnly) {
      const own = await instructorStageIds(schoolId, membership.id)
      if (!own.includes(lesson.swimmingClass.levelStageId)) {
        session.flash('error', 'You can only comment on your own lessons.')
        return response.redirect().back()
      }
    }
    if (lesson.date.toISODate()! > DateTime.now().toISODate()!) {
      session.flash('error', 'You can comment on a lesson once it has been taught.')
      return response.redirect().back()
    }

    const { good, bad, ugly } = await request.validateUsing(saveLessonDebriefValidator)
    if (!good && !bad && !ugly) {
      session.flash('error', 'Write at least one comment.')
      return response.redirect().back()
    }
    lesson.merge({
      debriefGood: good ?? null,
      debriefBad: bad ?? null,
      debriefUgly: ugly ?? null,
      debriefByMembershipId: membership.id,
      debriefedAt: DateTime.now(),
    })
    await lesson.save()

    session.flash('success', 'Lesson comment saved.')
    return response.redirect().back()
  }

  /**
   * Remove a planned lesson
   */
  @inject()
  async destroy(
    { auth, response, params, session }: HttpContext,
    authoring: ClassSeriesAuthoringService
  ) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const lesson = await ClassLesson.query()
      .where('id', params.id)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .preload('swimmingClass')
      .firstOrFail()

    if (!(await canManageStageLessons(schoolId, user.id, lesson.swimmingClass.levelStageId))) {
      session.flash('error', 'Only the lead instructor for this stage can remove its lessons.')
      return response.redirect().back()
    }

    // A lesson that has already been taught (today or in the past) can't be
    // removed — take attendance instead.
    if (lesson.date.toISODate()! <= DateTime.now().toISODate()!) {
      session.flash('error', 'Past lessons can’t be removed.')
      return response.redirect().back()
    }

    await authoring.removeLesson(lesson)

    session.flash('success', 'Lesson removed.')
    return response.redirect().back()
  }
}
