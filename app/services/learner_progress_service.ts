import { EnrollmentStatus } from '#values/enrollment_status'
import db from '@adonisjs/lucid/services/db'
import type { DateTime } from 'luxon'
import Enrollment from '#models/enrollment'
import EnrollmentPlan from '#models/enrollment_plan'
import EnrollmentStage from '#models/enrollment_stage'
import SwimYear from '#models/swim_year'
import LessonAttendance from '#models/lesson_attendance'
import type Membership from '#models/membership'
import StageInstructor from '#models/stage_instructor'
import { AttendanceStatus } from '#values/attendance_status'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'
import { RoleName } from '#values/role'

/** Each skill scores 0 (not yet), 1 (developing) or 2 (secure). */
export const SKILL_SCORE_MAX = 2
/** A learner moves on when their total reaches this share of the maximum. */
export const PASS_SHARE = 0.6
/** A learner this many marked lessons absent in a row needs following up. */
export const ABSENCE_STREAK = 3

export function passMark(maxTotal: number) {
  return Math.ceil(maxTotal * PASS_SHARE)
}

/**
 * The swim year and cycle the dashboard shows: the cycle running today, else the next one to
 * start (between cycles), else the one that ended most recently.
 */
export async function currentCycle(schoolId: number, today: DateTime) {
  const swimYears = await SwimYear.query().where('schoolId', schoolId).preload('terms')
  const cycles = swimYears.flatMap((swimYear) => swimYear.terms.map((term) => ({ swimYear, term })))
  const byStart = cycles.toSorted((a, b) => a.term.startsOn.toMillis() - b.term.startsOn.toMillis())
  return (
    byStart.find(({ term }) => today >= term.startsOn && today <= term.endsOn) ??
    byStart.find(({ term }) => term.startsOn > today) ??
    byStart.at(-1) ??
    null
  )
}

/** The learner's current stage at the school, with its enrolment and level. */
export async function learnerCurrentStage(schoolId: number, learnerId: number) {
  return EnrollmentStage.query()
    .where('status', EnrollmentStageStatus.CURRENT)
    .whereHas('enrollment', (enrollmentQuery) =>
      enrollmentQuery.where('schoolId', schoolId).where('learnerId', learnerId)
    )
    .preload('enrollment')
    .preload('levelStage', (stageQuery) => stageQuery.preload('level'))
    .orderBy('id', 'desc')
    .first()
}

/** The stage after `stage` on the same enrolment, if any. */
export async function nextStageOf(stage: EnrollmentStage) {
  return EnrollmentStage.query()
    .where('enrollmentId', stage.enrollmentId)
    .where('position', '>', stage.position)
    .preload('levelStage')
    .orderBy('position')
    .first()
}

/** The roles a member holds that decide what the cycle view shows them. */
export function viewerOf(membership: Membership | null) {
  const roles = membership?.roles.map((role) => role.name) ?? []
  const has = (name: string) => roles.includes(name)
  // Teachers and assistant coaches see only the stages they're assigned to.
  const ownOnly =
    (has(RoleName.TEACHER) || has(RoleName.ASSISTANT_COACH)) &&
    !has(RoleName.ADMINISTRATOR) &&
    !has(RoleName.HEAD_COACH)
  return { roles, ownOnly }
}

/** Level stages the member is assigned to teach. */
export async function instructorStageIds(schoolId: number, membershipId: number) {
  const rows = await StageInstructor.query()
    .where('schoolId', schoolId)
    .where('membershipId', membershipId)
    .select('levelStageId')
  return [...new Set(rows.map((row) => row.levelStageId))]
}

/** Active enrolments whose current stage is one of `stageIds`, with their learners. */
export async function currentStageEnrollments(schoolId: number, stageIds: number[]) {
  if (stageIds.length === 0) {
    return []
  }
  return (
    Enrollment.query()
      .where('schoolId', schoolId)
      // Offboarded learners' enrolments are withdrawn: they leave every stage list.
      .whereNotIn('status', [EnrollmentStatus.CANCELLED, EnrollmentStatus.WITHDRAWN])
      // Paused learners leave the Dashboard, its rosters and its alerts until they resume.
      .whereNull('pausedAt')
      .preload('learner', (learnerQuery) => learnerQuery.preload('signup'))
      .preload('enrollmentStages', (stageQuery) =>
        stageQuery.where('status', EnrollmentStageStatus.CURRENT).preload('levelStage')
      )
      .whereHas('enrollmentStages', (stageQuery) =>
        stageQuery.whereIn('levelStageId', stageIds).where('status', EnrollmentStageStatus.CURRENT)
      )
  )
}

export type Credits = { plan: string | null; allowed: number; used: number; left: number }

/**
 * Credits per learner for a swim year: every plan bought for the year's cycles adds its lessons,
 * and every lesson marked present or late uses one, make-ups included. Unused credits carry from
 * cycle to cycle and end with the swim year.
 */
export async function creditsFor(
  learnerIds: number[],
  swimYear: { id: number; startsOn: DateTime; endsOn: DateTime },
  schoolId: number
): Promise<Map<number, Credits>> {
  const credits = new Map<number, Credits>()
  if (learnerIds.length === 0) {
    return credits
  }
  const plans = await EnrollmentPlan.query()
    .whereHas('enrollment', (enrollmentQuery) =>
      enrollmentQuery.whereIn('learnerId', learnerIds).where('swimYearId', swimYear.id)
    )
    .preload('enrollment')
    .preload('plan')
    .orderBy('id')
  const used = await LessonAttendance.query()
    .whereIn('learnerId', learnerIds)
    .whereIn('status', [AttendanceStatus.PRESENT, AttendanceStatus.LATE])
    .whereHas('classLesson', (lessonQuery) =>
      lessonQuery
        .where('date', '>=', swimYear.startsOn.toISODate()!)
        .where('date', '<=', swimYear.endsOn.toISODate()!)
        .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
    )
    .count('* as total')
    .groupBy('learnerId')
    .select('learnerId')
  const usedBy = new Map(used.map((row) => [row.learnerId, Number(row.$extras.total)]))
  for (const learnerId of learnerIds) {
    const own = plans.filter((plan) => plan.enrollment.learnerId === learnerId)
    const allowed = own.reduce((total, plan) => total + plan.lessonsAllowed, 0)
    const spent = usedBy.get(learnerId) ?? 0
    credits.set(learnerId, {
      plan: own.at(-1)?.plan?.name ?? null,
      allowed,
      used: spent,
      left: Math.max(allowed - spent, 0),
    })
  }
  return credits
}

export type AbsenceStreak = { missed: number; lessonIds: number[]; lastAbsentLessonId: number }

/**
 * Learners whose latest marked lessons are all absences, at least ABSENCE_STREAK of them.
 * Lessons nobody marked don't break or extend a streak.
 */
export async function absenceStreaks(learnerIds: number[], schoolId: number) {
  const streaks = new Map<number, AbsenceStreak>()
  if (learnerIds.length === 0) {
    return streaks
  }
  const marks = await db
    .from('lesson_attendances')
    .join('class_lessons', 'class_lessons.id', 'lesson_attendances.class_lesson_id')
    .join('swimming_classes', 'swimming_classes.id', 'class_lessons.swimming_class_id')
    .where('swimming_classes.school_id', schoolId)
    .whereIn('lesson_attendances.learner_id', learnerIds)
    .select(
      'lesson_attendances.learner_id as learnerId',
      'lesson_attendances.status as status',
      'class_lessons.id as lessonId'
    )
    .orderBy('class_lessons.date', 'desc')
    .orderBy('class_lessons.id', 'desc')
  const byLearner = new Map<number, { status: string; lessonId: number }[]>()
  for (const mark of marks) {
    byLearner.set(mark.learnerId, [...(byLearner.get(mark.learnerId) ?? []), mark])
  }
  for (const [learnerId, list] of byLearner) {
    const run: number[] = []
    for (const mark of list) {
      if (mark.status !== AttendanceStatus.ABSENT) {
        break
      }
      run.push(mark.lessonId)
    }
    if (run.length >= ABSENCE_STREAK) {
      streaks.set(learnerId, { missed: run.length, lessonIds: run, lastAbsentLessonId: run[0] })
    }
  }
  return streaks
}
