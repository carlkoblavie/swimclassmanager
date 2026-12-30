import app from '@adonisjs/core/services/app'
import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import ClassLesson from '#models/class_lesson'
import { LessonPlanStatus } from '#values/lesson_plan_status'
import IncidentReport from '#models/incident_report'
import LearnerReflection from '#models/learner_reflection'
import LessonAttendance from '#models/lesson_attendance'
import Membership from '#models/membership'
import ParentFollowUp from '#models/parent_follow_up'
import SwimmingClass from '#models/swimming_class'
import {
  absenceStreaks,
  creditsFor,
  currentCycle,
  currentStageEnrollments,
  instructorStageIds,
  viewerOf,
} from '#services/learner_progress_service'
import ClassPageService from '#services/class_page_service'
import StageInstructorService from '#services/stage_instructor_service'
import type { TransformedInstructor } from '#transformers/swimming_class_transformer'
import { permissions } from '#start/permissions'
import { AttendanceStatus } from '#values/attendance_status'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { INCIDENT_KIND_LABELS, type IncidentKind } from '#values/incident_kind'
import { RoleName } from '#values/role'

/** Lessons this close (in days, today included) without a plan raise an alert. */
const PLAN_ALERT_DAYS = 3
/** Past lessons this recent with missing reflections raise an alert. */
const REFLECTION_ALERT_DAYS = 14

function formatTime(value: string | null): string {
  if (!value) {
    return 'Time TBC'
  }
  const [hour, minute] = value.split(':').map(Number)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return value
  }
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'pm' : 'am'}`
}

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

type StageInstructorMap = Map<number, TransformedInstructor[]>

/** Who teaches a lesson: its own coach, else its stage's instructors (lead first). */
function lessonStaff(lesson: ClassLesson, stageInstructors: StageInstructorMap) {
  if (lesson.coachMembershipId && lesson.coach) {
    return {
      instructor: lesson.coach.user?.fullName ?? lesson.coach.user?.email ?? null,
      instructorIds: [lesson.coachMembershipId],
    }
  }
  const staff = (stageInstructors.get(lesson.swimmingClass.levelStageId) ?? []).filter(
    (instructor) => instructor.type === 'membership'
  )
  const lead = staff.find((instructor) => instructor.role === ClassInstructorRole.LEAD) ?? staff[0]
  return {
    instructor: lead?.label ?? null,
    instructorIds: staff.map((instructor) => instructor.id),
  }
}

function lessonLabel(lesson: ClassLesson) {
  return [lesson.swimmingClass.name, lesson.swimmingClass.levelStage?.name]
    .filter(Boolean)
    .join(' · ')
}

/** Incident reports nobody has reviewed yet, for members who review them. */
async function incidentsToReview(schoolId: number, reviews: boolean) {
  if (!reviews) {
    return []
  }
  const reports = await IncidentReport.query()
    .where('schoolId', schoolId)
    .whereNull('reviewedAt')
    .preload('learners', (learnerQuery) => learnerQuery.orderBy('firstName'))
    .preload('classLesson', (lessonQuery) => lessonQuery.preload('swimmingClass'))
    .preload('reportedBy', (memberQuery) => memberQuery.preload('user'))
    .orderBy('id', 'desc')
  return reports.map((report) => ({
    id: report.id,
    kind: INCIDENT_KIND_LABELS[report.kind as IncidentKind] ?? report.kind,
    learners: report.learners.map((learner) => ({
      id: learner.id,
      name: `${learner.firstName} ${learner.lastName}`.trim(),
    })),
    lesson: `${report.classLesson.date.toFormat('ccc d LLL')}${report.occurredTime ? ` · ${report.occurredTime}` : ''} · ${report.classLesson.swimmingClass?.name ?? 'Lesson'}`,
    whatHappened: report.whatHappened,
    actionTaken: report.actionTaken,
    parentInformed: Boolean(report.parentInformed),
    reportedBy: report.reportedBy?.user?.fullName ?? report.reportedBy?.user?.email ?? null,
  }))
}

/** Lesson plans instructors have submitted, for members who approve them. Soonest lesson first. */
async function plansToReview(schoolId: number, reviews: boolean) {
  if (!reviews) {
    return []
  }
  const lessons = await ClassLesson.query()
    .where('planStatus', LessonPlanStatus.SUBMITTED)
    .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
    .preload('swimmingClass', (classQuery) => classQuery.preload('levelStage'))
    .preload('planSubmittedBy', (memberQuery) => memberQuery.preload('user'))
    .orderBy('date')
  return lessons.map((lesson) => ({
    lessonId: lesson.id,
    label: lessonLabel(lesson),
    when: `${lesson.date.toFormat('ccc d LLL')} · ${formatTime(lesson.startTime ?? lesson.swimmingClass.startTime)}`,
    submittedBy:
      lesson.planSubmittedBy?.user?.fullName ?? lesson.planSubmittedBy?.user?.email ?? null,
    href: `/classes/${lesson.swimmingClassId}?lessonId=${lesson.id}`,
  }))
}

export default class HomeController {
  /** The cycle view: where the current cycle is, this week's lessons and their learners. */
  async index({ auth, inertia, request }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const now = DateTime.now().setZone('Africa/Accra')
    const today = now.startOf('day')
    const todayIso = today.toISODate()!

    const [membership, cycle] = await Promise.all([
      Membership.query()
        .where('schoolId', schoolId)
        .where('userId', user.id)
        .preload('roles')
        .first(),
      currentCycle(schoolId, today),
    ])
    const { roles, ownOnly } = viewerOf(membership)
    const access = membership ? await permissions.createAccessFor(membership) : null
    const held = access?.permissions() ?? []
    const canPlan = held.includes('lesson.activities.manage')
    const seesReflections =
      held.includes('learner.reflect') ||
      held.includes('learner.comment') ||
      roles.includes(RoleName.ADMINISTRATOR)

    const greeting = `${greetingFor(now.hour)}, ${user.fullName ?? user.email}`
    const [incidents, reviews] = await Promise.all([
      incidentsToReview(schoolId, held.includes('incident.review')),
      plansToReview(schoolId, held.includes('lesson.review')),
    ])
    if (!cycle) {
      return inertia.render('home', {
        dashboard: {
          greeting,
          ownOnly,
          today: todayIso,
          cycle: null,
          week: null,
          weeks: [],
          instructors: [],
          lessons: [],
          rosters: {},
          alerts: { reviews, plans: [], absences: [], reflections: [], incidents },
        },
      })
    }
    const { swimYear, term } = cycle

    // The week to show: ?week=YYYY-MM-DD, else this week while the cycle runs, else its first.
    const termFirstWeek = term.startsOn.startOf('week')
    const termLastWeek = term.endsOn.startOf('week')
    const requested = DateTime.fromISO(String(request.input('week') ?? ''), {
      zone: 'Africa/Accra',
    })
    const fallback =
      today < term.startsOn ? termFirstWeek : today > term.endsOn ? termLastWeek : today
    const weekStart = (requested.isValid ? requested : fallback).startOf('week')
    const clampedStart =
      weekStart < termFirstWeek
        ? termFirstWeek
        : weekStart > termLastWeek
          ? termLastWeek
          : weekStart
    const weeks = Math.floor(termLastWeek.diff(termFirstWeek, 'weeks').weeks) + 1

    const ownStageIds =
      ownOnly && membership ? await instructorStageIds(schoolId, membership.id) : []
    const lessonsQuery = () =>
      ClassLesson.query()
        .where('termId', term.id)
        .whereHas('swimmingClass', (classQuery) =>
          classQuery.where('schoolId', schoolId).whereNull('cancelledAt')
        )
        .if(ownOnly, (query) =>
          query.where((ownQuery) => {
            ownQuery
              .whereHas('swimmingClass', (classQuery) =>
                classQuery.whereIn('levelStageId', ownStageIds)
              )
              .orWhere('coachMembershipId', membership!.id)
          })
        )
        .preload('swimmingClass', (classQuery) => classQuery.preload('level').preload('levelStage'))
        .preload('coach', (coachQuery) => coachQuery.preload('user'))
        .preload('debriefBy', (memberQuery) => memberQuery.preload('user'))
        .preload('lessonActivities')
        .orderBy('date')

    const [weekLessons, soonLessons, recentLessons] = await Promise.all([
      lessonsQuery()
        .where('date', '>=', termFirstWeek.toISODate()!)
        .where('date', '<=', termLastWeek.endOf('week').toISODate()!),
      canPlan
        ? lessonsQuery()
            .where('date', '>=', todayIso)
            .where('date', '<', today.plus({ days: PLAN_ALERT_DAYS }).toISODate()!)
        : Promise.resolve([] as ClassLesson[]),
      seesReflections
        ? lessonsQuery()
            .where('date', '<', todayIso)
            .where('date', '>=', today.minus({ days: REFLECTION_ALERT_DAYS }).toISODate()!)
        : Promise.resolve([] as ClassLesson[]),
    ])

    // Learners come from the stages this viewer sees: their own, or every stage taught this cycle.
    const termClasses = ownOnly
      ? []
      : await SwimmingClass.query()
          .where('schoolId', schoolId)
          .whereNull('cancelledAt')
          .whereHas('lessons', (lessonQuery) => lessonQuery.where('termId', term.id))
          .select('levelStageId')
    const termStageIds = ownOnly
      ? ownStageIds
      : termClasses.map((swimmingClass) => swimmingClass.levelStageId)
    const stageIds = [
      ...new Set([
        ...termStageIds,
        ...weekLessons.map((lesson) => lesson.swimmingClass.levelStageId),
      ]),
    ]
    const enrollments = await currentStageEnrollments(schoolId, stageIds)
    const learnerIds = [...new Set(enrollments.map((enrollment) => enrollment.learnerId))]
    const allLessons = [...weekLessons, ...soonLessons, ...recentLessons]
    const [stageInstructors, credits, streaks] = await Promise.all([
      new StageInstructorService().mapForSchool(
        schoolId,
        [...stageIds, ...allLessons.map((lesson) => lesson.swimmingClass.levelStageId)],
        false
      ),
      creditsFor(learnerIds, swimYear, schoolId),
      absenceStreaks(learnerIds, schoolId),
    ])

    const rosters: Record<
      number,
      Array<{
        id: number
        name: string
        startedOn: string | null
        streak: number
        credits: { plan: string | null; allowed: number; used: number; left: number }
      }>
    > = {}
    for (const enrollment of enrollments) {
      for (const stage of enrollment.enrollmentStages) {
        if (!stageIds.includes(stage.levelStageId)) {
          continue
        }
        const list = (rosters[stage.levelStageId] ??= [])
        if (list.some((learner) => learner.id === enrollment.learnerId)) {
          continue
        }
        list.push({
          id: enrollment.learnerId,
          name: `${enrollment.learner.firstName} ${enrollment.learner.lastName}`.trim(),
          startedOn: stage.startedAt?.setZone('Africa/Accra').toISODate() ?? null,
          streak: streaks.get(enrollment.learnerId)?.missed ?? 0,
          credits: credits.get(enrollment.learnerId) ?? {
            plan: null,
            allowed: 0,
            used: 0,
            left: 0,
          },
        })
      }
    }
    for (const list of Object.values(rosters)) {
      list.sort((a, b) => a.name.localeCompare(b.name))
    }

    const weekMarks = await LessonAttendance.query()
      .whereIn(
        'classLessonId',
        [...weekLessons, ...recentLessons].map((lesson) => lesson.id)
      )
      .select('classLessonId', 'learnerId', 'status')
    const lessons = weekLessons.map((lesson) => ({
      id: lesson.id,
      classId: lesson.swimmingClassId,
      className: lesson.swimmingClass.name,
      levelName: lesson.swimmingClass.level?.name ?? null,
      stageName: lesson.swimmingClass.levelStage?.name ?? null,
      stageId: lesson.swimmingClass.levelStageId,
      date: lesson.date.toISODate()!,
      weekStart: lesson.date.startOf('week').toISODate()!,
      dayLabel: lesson.date.toFormat('ccc d LLL'),
      time: formatTime(lesson.startTime ?? lesson.swimmingClass.startTime),
      durationMinutes: lesson.durationMinutes ?? lesson.swimmingClass.durationMinutes,
      hasPlan: lesson.lessonActivities.length > 0,
      debrief: lesson.debriefedAt
        ? {
            good: lesson.debriefGood,
            bad: lesson.debriefBad,
            ugly: lesson.debriefUgly,
            by: lesson.debriefBy?.user?.fullName ?? lesson.debriefBy?.user?.email ?? null,
            at: lesson.debriefedAt.toFormat('d LLL, h:mm a'),
          }
        : null,
      marked: weekMarks.filter((mark) => mark.classLessonId === lesson.id).length,
      href: `/classes/${lesson.swimmingClassId}?lessonId=${lesson.id}`,
      ...lessonStaff(lesson, stageInstructors),
    }))

    const instructorLabels = new Map<number, string>()
    for (const staff of stageInstructors.values()) {
      for (const instructor of staff) {
        if (instructor.type === 'membership') {
          instructorLabels.set(instructor.id, instructor.label)
        }
      }
    }
    for (const lesson of lessons) {
      if (lesson.instructor && lesson.instructorIds.length === 1) {
        instructorLabels.set(lesson.instructorIds[0], lesson.instructor)
      }
    }

    // Needs your attention.
    const plans = soonLessons
      .filter((lesson) => lesson.lessonActivities.length === 0)
      .map((lesson) => ({
        lessonId: lesson.id,
        label: lessonLabel(lesson),
        when: `${lesson.date.toFormat('ccc d LLL')} · ${formatTime(lesson.startTime ?? lesson.swimmingClass.startTime)}`,
        href: `/classes/${lesson.swimmingClassId}?lessonId=${lesson.id}`,
        ...lessonStaff(lesson, stageInstructors),
      }))

    const streakLearnerIds = [...streaks.keys()]
    const followUps = streakLearnerIds.length
      ? await ParentFollowUp.query().whereIn('learnerId', streakLearnerIds).orderBy('id', 'desc')
      : []
    const stageOfLearner = new Map<number, number>()
    for (const enrollment of enrollments) {
      const stage = enrollment.enrollmentStages[0]
      if (stage && !stageOfLearner.has(enrollment.learnerId)) {
        stageOfLearner.set(enrollment.learnerId, stage.levelStageId)
      }
    }
    const absences = enrollments
      .filter(
        (enrollment, index) =>
          streaks.has(enrollment.learnerId) &&
          enrollments.findIndex((other) => other.learnerId === enrollment.learnerId) === index
      )
      .map((enrollment) => {
        const streak = streaks.get(enrollment.learnerId)!
        const stageId = stageOfLearner.get(enrollment.learnerId) ?? 0
        const followUp = followUps.find(
          (sent) =>
            sent.learnerId === enrollment.learnerId &&
            sent.lastAbsentLessonId === streak.lastAbsentLessonId
        )
        const staff = (stageInstructors.get(stageId) ?? []).filter(
          (instructor) => instructor.type === 'membership'
        )
        return {
          learnerId: enrollment.learnerId,
          name: `${enrollment.learner.firstName} ${enrollment.learner.lastName}`.trim(),
          stageId,
          stageName: enrollment.enrollmentStages[0]?.levelStage?.name ?? null,
          missed: streak.missed,
          emailedOn: followUp ? followUp.createdAt.toFormat('d LLL') : null,
          hasParentEmail: Boolean(enrollment.learner.signup?.contactEmail),
          instructorIds: staff.map((instructor) => instructor.id),
        }
      })
      .sort((a, b) => b.missed - a.missed || a.name.localeCompare(b.name))

    const reflections: Array<{
      lessonId: number
      label: string
      when: string
      href: string
      missing: number
      of: number
      instructor: string | null
      instructorIds: number[]
    }> = []
    if (recentLessons.length > 0) {
      const written = await LearnerReflection.query()
        .whereIn(
          'classLessonId',
          recentLessons.map((lesson) => lesson.id)
        )
        .select('classLessonId', 'learnerId')
      for (const lesson of recentLessons.toReversed()) {
        // Reflections are owed for the learners who came: those marked present or late.
        const attended = weekMarks.filter(
          (mark) =>
            mark.classLessonId === lesson.id &&
            (mark.status === AttendanceStatus.PRESENT || mark.status === AttendanceStatus.LATE)
        )
        if (attended.length === 0) {
          continue
        }
        const missing = attended.filter(
          (mark) =>
            !written.some(
              (reflection) =>
                reflection.classLessonId === lesson.id && reflection.learnerId === mark.learnerId
            )
        ).length
        if (missing > 0) {
          reflections.push({
            lessonId: lesson.id,
            label: lessonLabel(lesson),
            when: lesson.date.toFormat('ccc d LLL'),
            href: `/classes/${lesson.swimmingClassId}?lessonId=${lesson.id}`,
            missing,
            of: attended.length,
            ...lessonStaff(lesson, stageInstructors),
          })
        }
      }
    }

    const weekStarts = Array.from({ length: weeks }, (_, index) =>
      termFirstWeek.plus({ weeks: index })
    )
    return inertia.render('home', {
      dashboard: {
        greeting,
        ownOnly,
        today: todayIso,
        cycle: {
          termId: term.id,
          yearName: swimYear.name,
          termName: term.name,
          dates: `${term.startsOn.toFormat('d LLL')} – ${term.endsOn.toFormat('d LLL yyyy')}`,
          week: Math.min(
            Math.max(Math.floor(today.startOf('week').diff(termFirstWeek, 'weeks').weeks) + 1, 1),
            weeks
          ),
          weeks,
          status: today < term.startsOn ? 'upcoming' : today > term.endsOn ? 'ended' : 'running',
        },
        week: clampedStart.toISODate()!,
        weeks: weekStarts.map((start, index) => ({
          start: start.toISODate()!,
          number: index + 1,
          label: `${start.toFormat('d LLL')} – ${start.endOf('week').toFormat('d LLL')}`,
        })),
        instructors: ownOnly
          ? []
          : [...instructorLabels]
              .map(([id, label]) => ({ id, label }))
              .sort((a, b) => a.label.localeCompare(b.label)),
        lessons,
        rosters,
        alerts: { reviews, plans, absences, reflections, incidents },
      },
    })
  }

  /**
   * One lesson's plan for the dashboard's side drawer, as the class page would show it to this
   * member: teachers and assistant coaches only see lessons on the stages they teach.
   */
  async lessonPlan(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const lesson = await ClassLesson.query()
      .where('id', ctx.params.id)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .firstOrFail()
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .preload('roles')
      .first()
    const { ownOnly } = viewerOf(membership)
    const classPages = await app.container.make(ClassPageService)
    const page = await classPages.forMember(user, lesson.swimmingClassId, {
      instructorMembershipId: ownOnly ? (membership?.id ?? 0) : null,
      withInstructorEmails: false,
      termId: lesson.termId,
    })
    const data = await ctx.serialize.withoutWrapping(
      {
        swimmingClass: page.swimmingClass,
        lessonPhases: page.lessonPhases,
        lessonSkillBank: page.lessonSkillBank,
        canManageLessons: page.canManageLessons,
      },
      ctx.containerResolver
    )
    if (!data.swimmingClass.lessons.some((planned) => planned.id === lesson.id)) {
      return ctx.response.notFound({ error: 'Lesson not found' })
    }
    return ctx.response.json({ ...data, lessonId: lesson.id })
  }
}
