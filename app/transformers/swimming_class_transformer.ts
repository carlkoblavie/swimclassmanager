import type { LessonPlanReviewAction, LessonPlanStatus } from '#values/lesson_plan_status'
import type LessonPlanReview from '#models/lesson_plan_review'
import { BaseTransformer } from '@adonisjs/core/transformers'
import { DateTime } from 'luxon'
import type ClassLesson from '#models/class_lesson'
import type CurriculumClass from '#models/curriculum_class'
import type Invitation from '#models/invitation'
import type LessonActivity from '#models/lesson_activity'
import type Level from '#models/level'
import type LevelStage from '#models/level_stage'
import type LevelStageActivity from '#models/level_stage_activity'
import type Membership from '#models/membership'
import type Program from '#models/program'
import type SchoolActivity from '#models/school_activity'
import type SchoolActivityCategory from '#models/school_activity_category'
import type StageInstructor from '#models/stage_instructor'
import type SwimYear from '#models/swim_year'
import type SwimmingClass from '#models/swimming_class'
import type Term from '#models/term'
import type User from '#models/user'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { levelTermKey } from '#services/class_lesson_capacity_service'
import {
  curriculumClassContent,
  type CurriculumClassContent,
} from '#services/curriculum_class_content'

type TransformedLessonActivity = {
  id: number
  schoolActivityId: number | null
  levelStageActivityId: number | null
  skillId: number | null
  categoryName: string | null
  lessonPhaseId: number | null
  phase: string | null
  name: string
  description: string | null
  durationMinutes: number | null
  ledBy: number | null
  successCue: string | null
  position: number
}

export type TransformedInstructor = {
  type: 'membership' | 'invitation'
  id: number
  role: number
  status: 'active' | 'pending'
  label: string
}

export const WEEKDAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
}

function formatTime(value: string): string {
  const parsed = DateTime.fromFormat(value, 'HH:mm')
  return parsed.isValid ? parsed.toFormat('h:mm a') : value
}

function parseEquipment(value: string | null): string[] {
  if (!value) {
    return []
  }

  try {
    const parsed = JSON.parse(value) as unknown
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    }
  } catch {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

/** A lesson's own skill ids, from its JSON `skills` column. */
export function parseSkillIds(value: string | null): number[] {
  if (!value) {
    return []
  }

  try {
    const parsed = JSON.parse(value) as unknown
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is number => typeof item === 'number')
    }
  } catch {
    return []
  }

  return []
}

function transformInstructor(
  instructor: StageInstructor,
  withEmails: boolean
): TransformedInstructor {
  const instructorPreloaded = instructor.$preloaded as {
    membership?: Membership
    invitation?: Invitation
  }
  const membership = instructorPreloaded.membership
  const invitation = instructorPreloaded.invitation
  const membershipPreloaded = membership?.$preloaded as { user?: User } | undefined
  const user = membershipPreloaded?.user ?? membership?.user

  if (membership) {
    return {
      type: 'membership',
      id: membership.id,
      role: instructor.role,
      status: 'active',
      label:
        user?.fullName?.trim() ||
        (withEmails ? user?.email : undefined) ||
        (withEmails ? 'Assigned instructor' : 'Instructor'),
    }
  }

  return {
    type: 'invitation',
    id: invitation?.id ?? instructor.invitationId ?? 0,
    role: instructor.role,
    status: 'pending',
    label:
      invitation?.inviteeFullName?.trim() ||
      (withEmails ? invitation?.email : undefined) ||
      (withEmails ? 'Pending instructor' : 'Invited instructor'),
  }
}

/** The name of a lesson's preloaded plan submitter or reviewer, if any. */
function memberName(lesson: ClassLesson, relation: 'planSubmittedBy' | 'planReviewedBy') {
  const member = (lesson.$preloaded as Record<string, Membership | undefined>)[relation]
  const user = member ? (member.$preloaded as { user?: User }).user : undefined
  return user ? user.fullName?.trim() || user.email : null
}

/** A lesson's own coach from its preloaded `coach.user`, when they don't staff its stage. */
function coachOf(lesson: ClassLesson): TransformedInstructor | null {
  const coach = (lesson.$preloaded as { coach?: Membership }).coach
  if (!coach) {
    return null
  }
  const user = (coach.$preloaded as { user?: User }).user
  return {
    type: 'membership',
    id: coach.id,
    role: ClassInstructorRole.LEAD,
    status: 'active',
    label: user?.fullName?.trim() || 'Coach',
  }
}

/**
 * Build a levelStageId → instructors map from a school's stage-instructor rows
 * (each preloaded with membership.user and invitation). Pass the result to the
 * transformer so classes and lessons show their stage's staffing. Without `withEmails`
 * a member or invitee with no name gets a neutral label instead of their email.
 */
export function buildStageInstructorMap(
  stageInstructors: StageInstructor[],
  withEmails = true
): Map<number, TransformedInstructor[]> {
  const map = new Map<number, TransformedInstructor[]>()
  for (const stageInstructor of stageInstructors) {
    const list = map.get(stageInstructor.levelStageId) ?? []
    list.push(transformInstructor(stageInstructor, withEmails))
    map.set(stageInstructor.levelStageId, list)
  }
  return map
}

export default class SwimmingClassTransformer extends BaseTransformer<SwimmingClass> {
  constructor(
    resource: SwimmingClass,
    // Lessons per Level and term (the Level's lesson cap is per term), keyed by `levelTermKey`.
    protected levelLessonCounts: Map<string, number> = new Map(),
    // Instructors now live on the stage (per school); keyed by levelStageId.
    protected stageInstructors: Map<number, TransformedInstructor[]> = new Map(),
    // Every term of the school's swim years, to name each lesson's stored cycle. Fetch once
    // per page, not per lesson.
    protected schoolTerms: Term[] = []
  ) {
    super(resource)
  }

  /** The name of the cycle (term) a lesson runs in, or null when it has none. */
  protected cycleName(termId: number | null): string | null {
    return this.schoolTerms.find((term) => term.id === termId)?.name ?? null
  }

  toObject() {
    const preloaded = this.resource.$preloaded as {
      level?: Level
      levelStage?: LevelStage
      curriculumClass?: CurriculumClass
      lessons?: ClassLesson[]
      term?: Term
    }
    const level = preloaded.level
    const levelPreloaded = level?.$preloaded as { program?: Program } | undefined
    const program = levelPreloaded?.program
    const stage = preloaded.levelStage
    // Content (name, aim, goals, skills, prerequisites, duration) is read live from the
    // curriculum class; preload it with `SwimmingClass.withCurriculumContent`.
    const content: CurriculumClassContent = preloaded.curriculumClass
      ? curriculumClassContent(preloaded.curriculumClass)
      : {
          name: this.resource.name,
          aim: null,
          durationMinutes: this.resource.durationMinutes,
          assessmentGoals: [],
          skills: [],
          prerequisites: [],
        }
    const lessons = (preloaded.lessons ?? []).toSorted(
      (a, b) => a.date.toMillis() - b.date.toMillis()
    )

    // Classes and lessons inherit their stage's instructors.
    const instructors = this.stageInstructors.get(this.resource.levelStageId) ?? []
    const leadInstructor =
      instructors.find((instructor) => instructor.role === ClassInstructorRole.LEAD) ?? null
    const supportingInstructors = instructors.filter(
      (instructor) => instructor.role === ClassInstructorRole.SUPPORTING
    )

    return {
      ...this.pick(this.resource, [
        'id',
        'schoolId',
        'levelId',
        'levelStageId',
        'curriculumClassId',
        'code',
        'location',
        'weekday',
        'maxLessons',
      ]),
      name: content.name,
      aim: content.aim,
      durationMinutes: content.durationMinutes,
      assessmentGoals: content.assessmentGoals,
      skills: content.skills,
      prerequisites: content.prerequisites,
      weekdayName: this.resource.weekday
        ? (WEEKDAY_NAMES[this.resource.weekday] ?? String(this.resource.weekday))
        : null,
      startTime: this.resource.startTime
        ? {
            raw: this.resource.startTime,
            formatted: formatTime(this.resource.startTime),
          }
        : null,
      isCancelled: this.resource.isCancelled,
      level: level
        ? {
            id: level.id,
            programId: level.programId,
            name: level.name,
            capacity: level.capacity,
            programName: program?.name ?? '',
          }
        : undefined,
      // The level's lesson cap is shared by all its classes in a term; the count is for the
      // cycle the page shows (`term`), when it shows one.
      lessonAllowance: level?.classesCount ?? null,
      levelLessonCount:
        level && preloaded.term
          ? (this.levelLessonCounts.get(levelTermKey(level.id, preloaded.term.id)) ?? 0)
          : null,
      enrolledCount: Number(this.resource.$extras.enrolledCount ?? 0),
      stage: stage
        ? {
            id: stage.id,
            code: stage.code,
            name: stage.name,
            skills: (stage.skills ?? []).map((skill) => ({
              id: skill.id,
              name: skill.name,
              passCriteria: skill.passCriteria,
              activities: (skill.activities ?? []).map((activity) => ({
                id: activity.id,
                name: activity.name,
              })),
            })),
          }
        : undefined,
      term: (() => {
        const term = preloaded.term
        if (!term) {
          return undefined
        }
        const termPreloaded = term.$preloaded as { swimYear?: SwimYear } | undefined
        return {
          id: term.id,
          name: term.name,
          swimYearName: termPreloaded?.swimYear?.name ?? '',
          startsOn: {
            raw: term.startsOn.toISODate() ?? '',
            formatted: term.startsOn.toFormat('d LLL yyyy'),
          },
          endsOn: {
            raw: term.endsOn.toISODate() ?? '',
            formatted: term.endsOn.toFormat('d LLL yyyy'),
          },
        }
      })(),
      instructors,
      leadInstructor,
      supportingInstructors,
      lessons: lessons.map((lesson) => {
        const lessonPreloaded = lesson.$preloaded as {
          lessonActivities?: LessonActivity[]
        }
        const lessonActivities = lessonPreloaded.lessonActivities ?? []
        // Lessons inherit the class's stage instructors; a lesson's own coach leads it instead.
        const coach = lesson.coachMembershipId
          ? (instructors.find(
              (instructor) =>
                instructor.type === 'membership' && instructor.id === lesson.coachMembershipId
            ) ?? coachOf(lesson))
          : null
        const lessonInstructors = instructors
        const lessonLeadInstructor = coach
          ? { ...coach, role: ClassInstructorRole.LEAD }
          : leadInstructor
        const lessonSupportingInstructors = supportingInstructors

        return {
          id: lesson.id,
          durationMinutes: lesson.durationMinutes ?? content.durationMinutes,
          date: {
            raw: lesson.date.toISODate() ?? '',
            formatted: lesson.date.toFormat('ccc d LLL yyyy'),
          },
          // The cycle (term) this lesson runs in.
          termId: lesson.termId,
          cycle: this.cycleName(lesson.termId),
          isMakeup: lesson.isMakeup,
          location: lesson.location ?? this.resource.location,
          coachMembershipId: lesson.coachMembershipId,
          objectives: lesson.objectives,
          skillIds: parseSkillIds(lesson.skills),
          startTime: lesson.startTime
            ? { raw: lesson.startTime, formatted: formatTime(lesson.startTime) }
            : null,
          equipment: parseEquipment(lesson.equipment),
          notes: lesson.notes,
          observation: lesson.observation,
          concludedAt: lesson.concludedAt
            ? {
                raw: lesson.concludedAt.toISO(),
                formatted: lesson.concludedAt.toFormat('d LLL yyyy, h:mm a'),
              }
            : null,
          isConcluded: lesson.concludedAt !== null,
          // Where the plan is in review: instructors submit drafts, head coaches approve them.
          plan: {
            status: lesson.planStatus as LessonPlanStatus,
            submittedBy: memberName(lesson, 'planSubmittedBy'),
            submittedAt: lesson.planSubmittedAt?.toFormat('d LLL, h:mm a') ?? null,
            reviewedBy: memberName(lesson, 'planReviewedBy'),
            reviewedAt: lesson.planReviewedAt?.toFormat('d LLL, h:mm a') ?? null,
            reviewNote: lesson.planReviewNote,
            // Newest first.
            log: (
              (lesson.$preloaded as { planReviews?: LessonPlanReview[] }).planReviews ?? []
            ).map((review) => {
              const member = (review.$preloaded as { membership?: Membership }).membership
              const reviewer = member ? (member.$preloaded as { user?: User }).user : undefined
              return {
                id: review.id,
                action: review.action as LessonPlanReviewAction,
                by: reviewer ? reviewer.fullName?.trim() || reviewer.email : null,
                at: review.createdAt.toFormat('d LLL, h:mm a'),
                note: review.note,
              }
            }),
          },
          instructors: lessonInstructors,
          leadInstructor: lessonLeadInstructor,
          supportingInstructors: lessonSupportingInstructors,
          activities: lessonActivities.flatMap((lessonActivity): TransformedLessonActivity[] => {
            const activityPreloaded = lessonActivity.$preloaded as {
              schoolActivity?: SchoolActivity
              levelStageActivity?: LevelStageActivity
            }
            const schoolActivity = activityPreloaded.schoolActivity
            const categoryPreloaded = schoolActivity?.$preloaded as
              | { category?: SchoolActivityCategory }
              | undefined
            if (schoolActivity || lessonActivity.schoolActivityId) {
              return [
                {
                  id: lessonActivity.id,
                  schoolActivityId: lessonActivity.schoolActivityId,
                  levelStageActivityId: null,
                  skillId: null,
                  categoryName:
                    lessonActivity.categoryName ??
                    categoryPreloaded?.category?.name ??
                    'Activity Bank',
                  name:
                    lessonActivity.activityName ??
                    schoolActivity?.name ??
                    'Removed activity bank item',
                  description:
                    lessonActivity.activityDescription ?? schoolActivity?.description ?? null,
                  durationMinutes:
                    lessonActivity.durationMinutes ?? schoolActivity?.durationMinutes ?? null,
                  ledBy: lessonActivity.ledBy ?? schoolActivity?.ledBy ?? null,
                  successCue: lessonActivity.successCue ?? schoolActivity?.successCue ?? null,
                  lessonPhaseId: lessonActivity.lessonPhaseId,
                  phase: lessonActivity.phase,
                  position: lessonActivity.position,
                },
              ]
            }
            const activity = lessonActivity.levelStageActivity
            if (!activity) {
              return []
            }
            return [
              {
                id: lessonActivity.id,
                schoolActivityId: null,
                levelStageActivityId: activity.id,
                name: activity.name,
                description: activity.description,
                categoryName: null,
                lessonPhaseId: lessonActivity.lessonPhaseId,
                phase: lessonActivity.phase,
                durationMinutes: null,
                ledBy: null,
                successCue: null,
                skillId: activity.levelStageSkillId,
                position: lessonActivity.position,
              },
            ]
          }),
        }
      }),
    }
  }
}
