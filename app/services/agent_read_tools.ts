import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import Enrollment from '#models/enrollment'
import Learner from '#models/learner'
import Signup from '#models/signup'
import LessonAttendance from '#models/lesson_attendance'
import type Membership from '#models/membership'
import SwimYear from '#models/swim_year'
import FinanceService, { formatMoney } from '#services/finance_service'
import { currentCyclePlan } from '#services/enrollment_plan_summary'
import {
  absenceStreaks,
  currentStageEnrollments,
  instructorStageIds,
  viewerOf,
} from '#services/learner_progress_service'
import StageInstructorService from '#services/stage_instructor_service'
import { permissions } from '#start/permissions'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { EnrollmentStatus } from '#values/enrollment_status'

const ZONE = 'Africa/Accra'
/** The most learners find_learners returns; the agent asks Isaac to narrow the search after that. */
export const FIND_LIMIT = 25
/** The longest span view_lessons covers in one call. */
export const LESSON_SPAN_DAYS = 31

export type LearnerStatusFilter = 'no_plan' | 'pending' | 'active' | 'paused' | 'withdrawn'

export type FindLearnersInput = {
  query?: string
  level?: string
  status?: LearnerStatusFilter
  needsStages?: boolean
  owes?: boolean
}

export type ViewLessonsInput = {
  from?: string
  to?: string
  className?: string
  lessonId?: number
  planStatus?: 'none' | 'draft' | 'submitted' | 'approved'
}

const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '')
/** Phones match on their last nine digits, so 024 555 1234 finds +233 24 555 1234. */
const phoneKey = (value: string | null | undefined) => digits(value).slice(-9)

function formatTime(value: string | null): string {
  if (!value) return 'time TBC'
  const [hour, minute] = value.split(':').map(Number)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'pm' : 'am'}`
}

async function heldPermissions(membership: Membership) {
  const access = await permissions.createAccessFor(membership)
  return access.permissions()
}

export class AgentToolError extends Error {}

/** The swim year the Enrolment page shows: the current one, else the next still running. */
async function enrolmentYear(schoolId: number) {
  const years = await SwimYear.query()
    .where('schoolId', schoolId)
    .where('endsOn', '>=', DateTime.now().setZone(ZONE).toISODate()!)
    .orderBy('startsOn')
  return years.find((year) => year.status === 'current') ?? years[0] ?? null
}

/**
 * Learners and their families, as the Enrolment page lists them: this swim year's enrolments,
 * only the member's own stages for instructors, and balances only for members who see Finance.
 */
export async function findLearners(membership: Membership, input: FindLearnersInput) {
  const held = await heldPermissions(membership)
  if (!held.includes('enrolment.view')) {
    throw new AgentToolError('Your role cannot view learners.')
  }
  const schoolId = membership.schoolId
  const swimYear = await enrolmentYear(schoolId)
  if (!swimYear) {
    return { swimYear: null, learners: [], more: 0 }
  }
  const { ownOnly } = viewerOf(membership)
  const ownStageIds = ownOnly ? await instructorStageIds(schoolId, membership.id) : []

  const enrollments = await Enrollment.query()
    .where('schoolId', schoolId)
    .where('swimYearId', swimYear.id)
    .if(input.status === 'withdrawn', (query) => query.where('status', EnrollmentStatus.WITHDRAWN))
    .if(input.status !== 'withdrawn', (query) =>
      query.whereNotIn('status', [EnrollmentStatus.CANCELLED, EnrollmentStatus.WITHDRAWN])
    )
    .if(ownOnly, (query) =>
      query.whereHas('enrollmentStages', (stageQuery) =>
        stageQuery.whereIn('levelStageId', ownStageIds)
      )
    )
    .preload('learner', (learnerQuery) => learnerQuery.preload('signup'))
    .preload('level')
    .preload('enrollmentStages', (stageQuery) =>
      stageQuery.preload('levelStage').orderBy('position')
    )
    .preload('plans', (planQuery) => planQuery.preload('plan').orderBy('id', 'desc'))
    .orderBy('createdAt', 'desc')
    .orderBy('id', 'desc')

  // Learners on a sign-up with no enrolment this swim year, such as imported ones, have no plan
  // yet. Instructors never see them: they aren't on anyone's stage.
  const planless =
    ownOnly || input.needsStages || input.level || (input.status && input.status !== 'no_plan')
      ? []
      : await Learner.query()
          .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', schoolId))
          .whereNull('offboardedAt')
          .whereDoesntHave('enrollments', (enrollmentQuery) =>
            enrollmentQuery
              .where('swimYearId', swimYear.id)
              .whereNot('status', EnrollmentStatus.CANCELLED)
          )
          .preload('signup')
          .orderBy('id', 'desc')
  const rows = [
    ...(input.status === 'no_plan' ? [] : enrollments).map((enrollment) => ({
      learner: enrollment.learner,
      enrollment: enrollment as Enrollment | null,
    })),
    ...planless.map((learner) => ({ learner, enrollment: null as Enrollment | null })),
  ]

  const words = (input.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const queryPhone = phoneKey(input.query)
  const level = input.level?.trim().toLowerCase()
  const matches = rows.filter(({ learner, enrollment }) => {
    const signup = learner.signup
    if (words.length > 0) {
      const phoneMatch =
        queryPhone.length >= 7 &&
        [signup?.contactPhone, signup?.whatsapp].some((phone) => phoneKey(phone) === queryPhone)
      const text = [learner.firstName, learner.lastName, signup?.contactName, signup?.contactEmail]
        .join(' ')
        .toLowerCase()
      if (!phoneMatch && !words.every((word) => text.includes(word))) return false
    }
    if (!enrollment) return true
    if (level && !enrollment.level?.name.toLowerCase().includes(level)) return false
    if (input.status === 'paused' && !enrollment.pausedAt) return false
    if (
      (input.status === 'pending' || input.status === 'active') &&
      (enrollment.status !== input.status || enrollment.pausedAt)
    ) {
      return false
    }
    if (input.needsStages) {
      const hasPlan = currentCyclePlan(enrollment.plans ?? [], enrollment.termId) !== null
      if (!hasPlan || enrollment.enrollmentStages.length > 0) return false
    }
    return true
  })

  const seesMoney = held.includes('finance.view')
  const balances = new Map<number, number>()
  if (seesMoney && matches.length > 0) {
    const lines = await new FinanceService().learnerLines(
      schoolId,
      matches.map((row) => row.learner.id)
    )
    for (const line of lines) {
      balances.set(line.learnerId, (balances.get(line.learnerId) ?? 0) + line.balance)
    }
  }
  const filtered =
    seesMoney && input.owes
      ? matches.filter((row) => (balances.get(row.learner.id) ?? 0) > 0)
      : matches

  const learners = filtered.slice(0, FIND_LIMIT).map(({ learner, enrollment }) => {
    const signup = learner.signup
    const plan = enrollment ? currentCyclePlan(enrollment.plans ?? [], enrollment.termId) : null
    const born = learner.dateOfBirth
    const age =
      born && born.year > 1900 ? Math.floor(DateTime.now().diff(born, 'years').years) : null
    return {
      learnerId: learner.id,
      enrolmentId: enrollment?.id ?? null,
      name: `${learner.firstName} ${learner.lastName}`.trim(),
      age,
      level: enrollment?.level?.name ?? null,
      status: !enrollment ? 'no_plan' : enrollment.pausedAt ? 'paused' : enrollment.status,
      pausedUntil: enrollment?.pausedAt ? (enrollment.resumeOn?.toISODate() ?? null) : null,
      plan: plan ? plan.plan.name : null,
      stages: (enrollment?.enrollmentStages ?? [])
        .map((stage) => stage.levelStage?.name)
        .filter(Boolean),
      family: signup
        ? {
            signupId: signup.id,
            parent: signup.contactName,
            phone: signup.contactPhone,
            email: signup.contactEmail,
          }
        : null,
      ...(seesMoney ? { owes: formatMoney(balances.get(learner.id) ?? 0) } : {}),
    }
  })
  return {
    swimYear: swimYear.name,
    learners,
    more: Math.max(0, filtered.length - FIND_LIMIT),
  }
}

function validDate(value: string | undefined, fallback: DateTime, field: string) {
  if (!value) return fallback
  const parsed = DateTime.fromISO(value, { zone: ZONE })
  if (!parsed.isValid) throw new AgentToolError(`${field} must be a date like 2027-01-15.`)
  return parsed.startOf('day')
}

/**
 * Lessons between two dates with who teaches them, their plan status, enrolled learners and,
 * once taught, attendance. Instructors see only their own lessons, as on the Dashboard. Asking
 * for one lesson by id also returns its planned activities.
 */
export async function viewLessons(membership: Membership, input: ViewLessonsInput) {
  const schoolId = membership.schoolId
  const today = DateTime.now().setZone(ZONE).startOf('day')
  const from = validDate(input.from, today, 'from')
  const to = validDate(input.to, from.plus({ days: 6 }), 'to')
  if (to < from) throw new AgentToolError('to must be on or after from.')
  if (to.diff(from, 'days').days >= LESSON_SPAN_DAYS) {
    throw new AgentToolError(`Ask for at most ${LESSON_SPAN_DAYS} days at a time.`)
  }

  const { ownOnly } = viewerOf(membership)
  const ownStageIds = ownOnly ? await instructorStageIds(schoolId, membership.id) : []
  const single = input.lessonId !== undefined
  const className = input.className?.trim().toLowerCase()

  const lessons = await ClassLesson.query()
    .whereHas('swimmingClass', (classQuery) =>
      classQuery.where('schoolId', schoolId).whereNull('cancelledAt')
    )
    .if(single, (query) => query.where('id', input.lessonId!))
    .if(!single, (query) =>
      query.where('date', '>=', from.toISODate()!).where('date', '<=', to.toISODate()!)
    )
    .if(ownOnly, (query) =>
      query.where((ownQuery) => {
        ownQuery
          .whereHas('swimmingClass', (classQuery) =>
            classQuery.whereIn('levelStageId', ownStageIds)
          )
          .orWhere('coachMembershipId', membership.id)
      })
    )
    .preload('swimmingClass', (classQuery) => classQuery.preload('level').preload('levelStage'))
    .preload('coach', (coachQuery) => coachQuery.preload('user'))
    .preload('lessonActivities', (activityQuery) => activityQuery.orderBy('position'))
    .orderBy('date')
    .orderBy('startTime')

  const shown = lessons.filter((lesson) => {
    if (!className) return true
    const label = [
      lesson.swimmingClass.name,
      lesson.swimmingClass.level?.name,
      lesson.swimmingClass.levelStage?.name,
    ]
      .join(' ')
      .toLowerCase()
    return label.includes(className)
  })
  if (single && shown.length === 0) {
    throw new AgentToolError('No such lesson, or it is not one of yours.')
  }

  const stageIds = [...new Set(shown.map((lesson) => lesson.swimmingClass.levelStageId))]
  const [enrollments, stageInstructors, marks] = await Promise.all([
    currentStageEnrollments(schoolId, stageIds),
    new StageInstructorService().mapForSchool(schoolId, stageIds, false),
    shown.length
      ? LessonAttendance.query()
          .whereIn(
            'classLessonId',
            shown.map((lesson) => lesson.id)
          )
          .preload('learner')
      : Promise.resolve([] as LessonAttendance[]),
  ])

  const result = shown
    .map((lesson) => {
      const stageId = lesson.swimmingClass.levelStageId
      const planStatus = lesson.lessonActivities.length === 0 ? 'none' : lesson.planStatus
      const staff = (stageInstructors.get(stageId) ?? []).filter(
        (instructor) => instructor.type === 'membership'
      )
      const lead = staff.find((instructor) => instructor.role === ClassInstructorRole.LEAD)
      const instructors =
        lesson.coachMembershipId && lesson.coach
          ? [lesson.coach.user?.fullName ?? lesson.coach.user?.email ?? 'Coach']
          : [lead, ...staff.filter((instructor) => instructor !== lead)]
              .filter((instructor) => instructor !== undefined)
              .map((instructor) => instructor.label)
      const learners = enrollments
        .filter((enrollment) =>
          enrollment.enrollmentStages.some((stage) => stage.levelStageId === stageId)
        )
        .map((enrollment) =>
          `${enrollment.learner.firstName} ${enrollment.learner.lastName}`.trim()
        )
        .sort((a, b) => a.localeCompare(b))
      const lessonMarks = marks.filter((mark) => mark.classLessonId === lesson.id)
      const attendance =
        lessonMarks.length === 0
          ? null
          : Object.fromEntries(
              ['present', 'late', 'absent'].map((status) => [
                status,
                lessonMarks
                  .filter((mark) => mark.status === status)
                  .map((mark) => `${mark.learner.firstName} ${mark.learner.lastName}`.trim())
                  .sort((a, b) => a.localeCompare(b)),
              ])
            )
      return {
        lessonId: lesson.id,
        date: lesson.date.toISODate()!,
        day: lesson.date.toFormat('ccc d LLL'),
        time: formatTime(lesson.startTime ?? lesson.swimmingClass.startTime),
        className: lesson.swimmingClass.name,
        level: lesson.swimmingClass.level?.name ?? null,
        stage: lesson.swimmingClass.levelStage?.name ?? null,
        instructors,
        planStatus,
        ...(lesson.planReviewNote && planStatus === 'draft'
          ? { sentBackNote: lesson.planReviewNote }
          : {}),
        enrolled: learners.length,
        learners,
        attendance,
        ...(single
          ? {
              objectives: lesson.objectives,
              skills: lesson.skills,
              activities: lesson.lessonActivities.map((activity) => ({
                phase: activity.phase,
                name: activity.activityName,
                minutes: activity.durationMinutes,
                description: activity.activityDescription,
                successCue: activity.successCue,
              })),
            }
          : {}),
      }
    })
    .filter((lesson) => !input.planStatus || lesson.planStatus === input.planStatus)

  return {
    from: single ? null : from.toISODate(),
    to: single ? null : to.toISODate(),
    scope: ownOnly ? 'your lessons' : 'all lessons',
    lessons: result,
  }
}

/** Values the sign-up import and sign_up_learner use when a detail wasn't given. */
const PLACEHOLDER = /^(tbc|not given)\b/i
const isPlaceholder = (value: string | null | undefined) => !value || PLACEHOLDER.test(value.trim())
const isPlaceholderEmail = (value: string | null | undefined) =>
  !value || /^tbc\./i.test(value) || /@example\.com$/i.test(value)

/**
 * Families whose sign-up still has placeholder details, such as imported ones: TBC contact
 * fields, example.com emails, and learners with TBC details or an unknown date of birth.
 */
export async function incompleteFamilies(schoolId: number) {
  const signups = await Signup.query()
    .where('schoolId', schoolId)
    .whereHas('learners', (learnerQuery) => learnerQuery.whereNull('offboardedAt'))
    .preload('learners', (learnerQuery) => learnerQuery.whereNull('offboardedAt').orderBy('id'))
    .orderBy('id')
  return signups
    .map((signup) => {
      const missing = [
        isPlaceholder(signup.contactName) && 'parent name',
        isPlaceholder(signup.contactPhone) && 'phone',
        Boolean(signup.whatsapp) && isPlaceholder(signup.whatsapp) && 'WhatsApp',
        isPlaceholderEmail(signup.contactEmail) && 'email',
      ].filter((field): field is string => Boolean(field))
      const learners = signup.learners
        .map((learner) => ({
          learnerId: learner.id,
          name: `${learner.firstName} ${learner.lastName}`.trim(),
          missing: [
            learner.age === null && 'date of birth',
            isPlaceholder(learner.nationality) && 'nationality',
            isPlaceholder(learner.residentialLocation) && 'where they live',
            isPlaceholder(learner.medicalInfo) && 'medical information',
          ].filter((field): field is string => Boolean(field)),
        }))
        .filter((learner) => learner.missing.length > 0)
      return {
        signupId: signup.id,
        parent: signup.contactName,
        phone: signup.contactPhone,
        email: signup.contactEmail,
        missing,
        learners,
      }
    })
    .filter((family) => family.missing.length > 0 || family.learners.length > 0)
}

/**
 * Everything to sort out before the coming lessons, in one call: lessons without an approved
 * plan, learners with no plan or no stages, families who owe, learners missing lessons in a
 * row, and families with placeholder details. Each part shows only to roles that see it on the
 * website, and instructors see only their own lessons and learners.
 */
export async function weekAhead(membership: Membership, input: { from?: string; to?: string }) {
  const held = await heldPermissions(membership)
  const schoolId = membership.schoolId
  const { ownOnly } = viewerOf(membership)
  const lessons = await viewLessons(membership, input)
  const unplanned = lessons.lessons
    .filter((lesson) => lesson.planStatus !== 'approved')
    .map((lesson) => ({
      lessonId: lesson.lessonId,
      day: lesson.day,
      time: lesson.time,
      className: lesson.className,
      instructors: lesson.instructors,
      planStatus: lesson.planStatus,
      enrolled: lesson.enrolled,
      ...('sentBackNote' in lesson ? { sentBackNote: lesson.sentBackNote } : {}),
    }))

  const sees = held.includes('enrolment.view')
  const list = async (filter: FindLearnersInput, withBalance = false) => {
    const found = await findLearners(membership, filter)
    return {
      count: found.learners.length + found.more,
      learners: found.learners.map((learner) => ({
        learnerId: learner.learnerId,
        enrolmentId: learner.enrolmentId,
        name: learner.name,
        level: learner.level,
        family: learner.family?.parent ?? null,
        ...(withBalance && 'owes' in learner ? { owes: learner.owes } : {}),
      })),
    }
  }

  const ownStageIds = ownOnly ? await instructorStageIds(schoolId, membership.id) : []
  const enrolled = sees
    ? await Enrollment.query()
        .where('schoolId', schoolId)
        .whereNotIn('status', [EnrollmentStatus.CANCELLED, EnrollmentStatus.WITHDRAWN])
        .whereNull('pausedAt')
        .if(ownOnly, (query) =>
          query.whereHas('enrollmentStages', (stageQuery) =>
            stageQuery.whereIn('levelStageId', ownStageIds)
          )
        )
        .preload('learner')
    : []
  const streaks = await absenceStreaks(
    [...new Set(enrolled.map((enrollment) => enrollment.learnerId))],
    schoolId
  )
  const absences = [...streaks]
    .map(([learnerId, streak]) => {
      const learner = enrolled.find((enrollment) => enrollment.learnerId === learnerId)!.learner
      return {
        learnerId,
        name: `${learner.firstName} ${learner.lastName}`.trim(),
        missedInARow: streak.missed,
      }
    })
    .sort((a, b) => b.missedInARow - a.missedInARow || a.name.localeCompare(b.name))

  const families =
    held.includes('signup.view') && !ownOnly ? await incompleteFamilies(schoolId) : null

  return {
    from: lessons.from,
    to: lessons.to,
    scope: lessons.scope,
    lessonsWithoutApprovedPlan: unplanned,
    ...(sees && !ownOnly
      ? {
          learnersWithoutPlan: await list({ status: 'no_plan' }),
          learnersWithoutStages: await list({ needsStages: true }),
        }
      : {}),
    ...(held.includes('finance.view') ? { learnersWhoOwe: await list({ owes: true }, true) } : {}),
    ...(sees ? { missingLessonsInARow: absences } : {}),
    ...(families
      ? {
          familiesWithMissingDetails: {
            count: families.length,
            families: families.slice(0, FIND_LIMIT),
          },
        }
      : {}),
    note:
      `Lists show at most ${FIND_LIMIT} learners or families; count is the full number. ` +
      'Fix items with add_plan, assign_stages, review_lesson_plan and update_family, each confirmed in the chat.',
  }
}
