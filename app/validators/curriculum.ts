import vine from '@vinejs/vine'

export const storeCurriculumValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
})

export const updateCurriculumValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
  status: vine.enum(['draft', 'published'] as const).optional(),
})
