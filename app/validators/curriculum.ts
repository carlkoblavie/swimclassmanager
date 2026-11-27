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

export const storeCurriculumPlacementValidator = vine.create({
  classId: vine.number().positive().optional(),
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  durationMinutes: vine.number().withoutDecimals().min(1).max(600).optional(),
})

export const updateCurriculumPlacementValidator = vine.create({
  move: vine.enum(['up', 'down'] as const),
})

export const updateCurriculumClassValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  durationMinutes: vine.number().withoutDecimals().min(1).max(600).optional(),
  mainObjective: vine.string().trim().maxLength(2000).nullable().optional(),
})

export const curriculumClassGoalValidator = vine.create({
  text: vine.string().trim().minLength(1).maxLength(500),
})

export const storeCurriculumClassSkillValidator = vine.create({
  skillBankSkillId: vine.number().positive(),
})

export const storeCurriculumStageSkillValidator = vine.create({
  skillBankSkillId: vine.number().positive(),
})

export const storeCurriculumImportValidator = vine.create({
  levelId: vine.number().positive(),
})

export const storeCurriculumClassPrerequisiteValidator = vine.create({
  prerequisiteClassId: vine.number().positive(),
})

export const storeCurriculumClassLessonValidator = vine.create({
  title: vine.string().trim().minLength(1).maxLength(160),
})

export const updateCurriculumClassLessonValidator = vine.create({
  title: vine.string().trim().minLength(1).maxLength(160).optional(),
  move: vine.enum(['earlier', 'later'] as const).optional(),
})

export const storeCurriculumLessonActivityValidator = vine.create({
  schoolActivityId: vine.number().positive(),
})

export const updateCurriculumLessonActivityValidator = vine.create({
  move: vine.enum(['earlier', 'later'] as const),
})
