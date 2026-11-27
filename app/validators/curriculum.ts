import vine from '@vinejs/vine'

export const storeCurriculumValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
})

export const updateCurriculumValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
  status: vine.enum(['draft', 'published'] as const).optional(),
})

export const storeCurriculumStageValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
})

export const updateCurriculumStageValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  move: vine.enum(['earlier', 'later'] as const).optional(),
})
