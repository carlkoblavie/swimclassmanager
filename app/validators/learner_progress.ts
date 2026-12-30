import vine from '@vinejs/vine'
import { SKILL_SCORE_MAX } from '#services/learner_progress_service'

const note = () => vine.string().trim().maxLength(2000).optional()

export const saveReflectionValidator = vine.create({
  lessonId: vine.number().withoutDecimals().positive(),
  strongPoints: note(),
  weakPoints: note(),
  nextFocus: note(),
})

export const saveCommentValidator = vine.create({
  termId: vine.number().withoutDecimals().positive(),
  body: vine.string().trim().minLength(1).maxLength(4000),
})

export const submitAssessmentValidator = vine.create({
  termId: vine.number().withoutDecimals().positive(),
  scores: vine
    .array(
      vine.object({
        skillId: vine.number().withoutDecimals().positive(),
        score: vine.number().withoutDecimals().min(0).max(SKILL_SCORE_MAX),
      })
    )
    .minLength(1)
    .maxLength(100),
})

export const confirmPlacementValidator = vine.create({
  termId: vine.number().withoutDecimals().positive(),
  decision: vine.enum(['advance', 'repeat'] as const),
})

export const sendFollowUpValidator = vine.create({
  subject: vine.string().trim().minLength(1).maxLength(200),
  body: vine.string().trim().minLength(1).maxLength(5000),
})

export const storeIncidentValidator = vine.create({
  lessonId: vine.number().withoutDecimals().positive(),
  learnerIds: vine.array(vine.number().withoutDecimals().positive()).distinct().optional(),
  kind: vine.enum(['injury', 'near_miss', 'behaviour', 'safety', 'other'] as const),
  occurredTime: vine
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  whatHappened: vine.string().trim().minLength(1).maxLength(4000),
  actionTaken: vine.string().trim().maxLength(4000).optional(),
  parentInformed: vine.boolean().optional(),
})
