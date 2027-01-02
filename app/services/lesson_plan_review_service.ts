import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import Membership from '#models/membership'
import LessonPlanException from '#exceptions/lesson_plan_exception'
import { LessonPlanReviewAction, LessonPlanStatus } from '#values/lesson_plan_status'

export const TAUGHT_MESSAGE = 'Lessons that have already been taught can’t be planned.'

/** Today's and past lessons have been taught: their plan is fixed. */
export function isTaught(lesson: ClassLesson) {
  return lesson.date.toISODate()! <= DateTime.now().toISODate()!
}

export function activeMembership(schoolId: number, userId: number) {
  return Membership.query()
    .where('schoolId', schoolId)
    .where('userId', userId)
    .whereNull('disabledAt')
    .preload('user')
    .firstOrFail()
}

/** Adds a step to the plan's review log. */
export function logReview(
  lesson: ClassLesson,
  membershipId: number,
  action: LessonPlanReviewAction,
  note: string | null = null
) {
  return lesson.related('planReviews').create({ membershipId, action, note })
}

/**
 * A head coach or administrator approves a lesson plan, or sends it back to its instructor as a
 * draft with an optional note. Shared by the website and the agent tools.
 */
export default class LessonPlanReviewService {
  async approve(schoolId: number, userId: number, lessonId: number): Promise<ClassLesson> {
    const { lesson, reviewer } = await this.load(schoolId, userId, lessonId)
    lesson.merge({
      planStatus: LessonPlanStatus.APPROVED,
      planReviewedAt: DateTime.now(),
      planReviewedByMembershipId: reviewer.id,
      planReviewNote: null,
    })
    await lesson.save()
    await logReview(lesson, reviewer.id, LessonPlanReviewAction.APPROVED)
    return lesson
  }

  async sendBack(
    schoolId: number,
    userId: number,
    lessonId: number,
    note: string | null
  ): Promise<ClassLesson> {
    const { lesson, reviewer } = await this.load(schoolId, userId, lessonId)
    lesson.merge({
      planStatus: LessonPlanStatus.DRAFT,
      planReviewedAt: DateTime.now(),
      planReviewedByMembershipId: reviewer.id,
      planReviewNote: note,
    })
    await lesson.save()
    await logReview(lesson, reviewer.id, LessonPlanReviewAction.SENT_BACK, note)
    return lesson
  }

  private async load(schoolId: number, userId: number, lessonId: number) {
    const lesson = await ClassLesson.query()
      .where('id', lessonId)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .first()
    if (!lesson) {
      throw new LessonPlanException('Choose a lesson at this school.')
    }
    if (isTaught(lesson)) {
      throw new LessonPlanException(TAUGHT_MESSAGE)
    }
    return { lesson, reviewer: await activeMembership(schoolId, userId) }
  }
}
