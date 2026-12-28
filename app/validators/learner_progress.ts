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
