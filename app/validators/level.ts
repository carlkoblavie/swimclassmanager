import vine from '@vinejs/vine'

export const updateLevelCurriculumValidator = vine.create({
  curriculumId: vine.number().positive().nullable(),
  stageCount: vine.number().withoutDecimals().min(1).nullable().optional(),
  // The Programs page term to return to.
  termId: vine.number().positive().withoutDecimals().optional(),
})
