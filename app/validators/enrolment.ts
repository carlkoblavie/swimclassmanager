import vine from '@vinejs/vine'

export const placeLearnersValidator = vine.create({
  learnerIds: vine
    .array(vine.number().withoutDecimals().positive())
    .minLength(1)
    .maxLength(100)
    .distinct(),
  swimmingClassId: vine.number().withoutDecimals().positive(),
  startDate: vine.date({ formats: ['YYYY-MM-DD'] }),
  lessonIds: vine.array(vine.number().withoutDecimals().positive()).distinct().optional(),
})

export const withdrawLearnerValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
})

// Assign a learner's enrollment to one or more stages of their level.
export const assignStagesValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
  levelStageIds: vine
    .array(vine.number().withoutDecimals().positive())
    .minLength(1)
    .maxLength(50)
    .distinct(),
})

export const advanceStageValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
})

export const clearStagesValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
})

export const pauseEnrollmentValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
  reason: vine.string().trim().maxLength(500).nullable().optional(),
  // Optional and only a reminder: the learner comes back when an administrator resumes them.
  resumeOn: vine
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
})

export const resumeEnrollmentValidator = vine.create({
  enrollmentId: vine.number().withoutDecimals().positive(),
})
