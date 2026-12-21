import vine from '@vinejs/vine'
import { LESSON_ACTIVITY_LEADER_VALUES } from '#values/lesson_activity_leader'

const instructorFields = {
  // One lead instructor, plus optional assistant instructors.
  leadInstructorMembershipId: vine.number().withoutDecimals().positive().optional(),
  leadInstructorInvitationId: vine.number().withoutDecimals().positive().optional(),
  supportingInstructorMembershipIds: vine
    .array(vine.number().withoutDecimals().positive())
    .distinct()
    .optional(),
  supportingInstructorInvitationIds: vine
    .array(vine.number().withoutDecimals().positive())
    .distinct()
    .optional(),
  // Optionally invite one new teacher and attach them alongside the above.
  inviteTeacherEmail: vine.string().trim().normalizeEmail().email().maxLength(254).optional(),
  inviteTeacherFirstName: vine.string().trim().minLength(1).maxLength(120).optional(),
  inviteTeacherLastName: vine.string().trim().minLength(1).maxLength(120).optional(),
  inviteTeacherPhone: vine.string().trim().minLength(1).maxLength(50).optional(),
  inviteTeacherCertifications: vine
    .array(vine.string().trim().minLength(1).maxLength(120))
    .optional(),
}

// Assign a school's instructors (one lead, many assistants) to a curriculum
// stage. Classes and lessons in that stage follow this staffing.
export const assignStageInstructorsValidator = vine.create({
  levelStageId: vine
    .number()
    .withoutDecimals()
    .positive()
    .exists({ table: 'level_stages', column: 'id' }),
  ...instructorFields,
})

export const storeClassLessonValidator = vine.create({
  objectives: vine.array(vine.string().trim().minLength(1).maxLength(500)).minLength(1),
  equipment: vine.array(vine.string().trim().minLength(1).maxLength(120)).distinct().optional(),
  schoolActivityIds: vine.array(vine.number().withoutDecimals().positive()).optional(),
  schoolActivityDurations: vine.array(vine.number().withoutDecimals().positive()).optional(),
  schoolActivityLedBys: vine
    .array(vine.number().withoutDecimals().in(LESSON_ACTIVITY_LEADER_VALUES))
    .optional(),
  customActivityNames: vine.array(vine.string().trim().minLength(1).maxLength(120)).optional(),
  customActivityCategoryIds: vine.array(vine.number().withoutDecimals().positive()).optional(),
  customActivityDescriptions: vine
    .array(vine.string().trim().maxLength(2000).nullable())
    .optional(),
  customActivitySuccessCues: vine.array(vine.string().trim().maxLength(255).nullable()).optional(),
  customActivityDurations: vine.array(vine.number().withoutDecimals().positive()).optional(),
  customActivityLedBys: vine
    .array(vine.number().withoutDecimals().in(LESSON_ACTIVITY_LEADER_VALUES))
    .optional(),
  notes: vine.string().trim().maxLength(2000).nullable().optional(),
  observation: vine.string().trim().maxLength(2000).nullable().optional(),
  intent: vine.string().trim().maxLength(20).optional(),
})

export const updateLessonActivitiesValidator = vine.create({
  schoolActivityIds: vine.array(vine.number().withoutDecimals().positive()).optional(),
  schoolActivityDurations: vine.array(vine.number().withoutDecimals().positive()).optional(),
  schoolActivityLedBys: vine
    .array(vine.number().withoutDecimals().in(LESSON_ACTIVITY_LEADER_VALUES))
    .optional(),
  customActivityNames: vine.array(vine.string().trim().minLength(1).maxLength(120)).optional(),
  customActivityCategoryIds: vine.array(vine.number().withoutDecimals().positive()).optional(),
  customActivityDescriptions: vine
    .array(vine.string().trim().maxLength(2000).nullable())
    .optional(),
  customActivitySuccessCues: vine.array(vine.string().trim().maxLength(255).nullable()).optional(),
  customActivityDurations: vine.array(vine.number().withoutDecimals().positive()).optional(),
  customActivityLedBys: vine
    .array(vine.number().withoutDecimals().in(LESSON_ACTIVITY_LEADER_VALUES))
    .optional(),
})

// Schedule a curriculum class's lessons in a Level for a term. The class
// instance is found or created from (term, Level, curriculum class).
export const generateClassLessonsValidator = vine.create({
  termId: vine.number().withoutDecimals().positive(),
  levelId: vine.number().withoutDecimals().positive(),
  curriculumClassId: vine.number().withoutDecimals().positive(),
  startDate: vine.date({ formats: ['YYYY-MM-DD'] }),
  endDate: vine.date({ formats: ['YYYY-MM-DD'] }).afterOrSameAs('startDate'),
  startTime: vine
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/),
  weekdays: vine
    .array(vine.number().withoutDecimals().min(1).max(7))
    .minLength(1)
    .maxLength(7)
    .distinct(),
  location: vine.string().trim().maxLength(255).nullable().optional(),
  isMakeup: vine.boolean().optional(),
})

export const copyLessonActivitiesValidator = vine.create({
  targetLessonIds: vine
    .array(vine.number().withoutDecimals().positive())
    .minLength(1)
    .maxLength(100)
    .distinct(),
})

// Update a single lesson's plan: date/time, objectives, and skills. Instructors
// are set at the stage, not per lesson.
export const updateLessonPlanValidator = vine.create({
  date: vine.date({ formats: ['YYYY-MM-DD'] }).optional(),
  startTime: vine
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  location: vine.string().trim().maxLength(255).nullable().optional(),
  coachMembershipId: vine.number().withoutDecimals().positive().nullable().optional(),
  objectives: vine.array(vine.string().trim().minLength(1).maxLength(500)).minLength(1),
  skillIds: vine.array(vine.number().withoutDecimals().positive()).distinct().minLength(1),
})

export type StoreClassLessonInput = Awaited<ReturnType<typeof storeClassLessonValidator.validate>>
export type UpdateLessonActivitiesInput = Awaited<
  ReturnType<typeof updateLessonActivitiesValidator.validate>
>
export type ScheduleClassLessonsInput = Awaited<
  ReturnType<typeof generateClassLessonsValidator.validate>
>
export type UpdateLessonPlanInput = Awaited<ReturnType<typeof updateLessonPlanValidator.validate>>
export type AssignStageInstructorsInput = Awaited<
  ReturnType<typeof assignStageInstructorsValidator.validate>
>

/** Schedule one child onto one lesson. */
export const bookLessonValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
})

/** Schedule one child onto a class's weekly slot (weekday and start time) in one cycle. */
export const bookSlotValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
  termId: vine.number().withoutDecimals().positive(),
  weekday: vine.number().withoutDecimals().min(1).max(7),
  startTime: vine
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
})
