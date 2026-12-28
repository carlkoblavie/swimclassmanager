import vine from '@vinejs/vine'

export const storeCurriculumValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
})

export const updateCurriculumValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  move: vine.enum(['earlier', 'later'] as const).optional(),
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
  lessonsCount: vine.number().withoutDecimals().min(1).max(200).optional(),
  // A new class's details, saved with it in one step.
  mainObjective: vine.string().trim().maxLength(2000).nullable().optional(),
  goals: vine.array(vine.string().trim().minLength(1).maxLength(500)).maxLength(50).optional(),
  skillBankSkillIds: vine.array(vine.number().positive()).distinct().maxLength(100).optional(),
  prerequisiteClassIds: vine.array(vine.number().positive()).distinct().maxLength(50).optional(),
})

export const updateCurriculumPlacementValidator = vine.create({
  move: vine.enum(['up', 'down'] as const),
})

export const storeCurriculumClassValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  durationMinutes: vine.number().withoutDecimals().min(1).max(600),
  lessonsCount: vine.number().withoutDecimals().min(1).max(200),
})

export const updateCurriculumClassValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  durationMinutes: vine.number().withoutDecimals().min(1).max(600).optional(),
  lessonsCount: vine.number().withoutDecimals().min(1).max(200).optional(),
  mainObjective: vine.string().trim().maxLength(2000).nullable().optional(),
  // The edit drawer sends the whole set of details; a missing list then means none.
  replaceDetails: vine.boolean().optional(),
  goals: vine.array(vine.string().trim().minLength(1).maxLength(500)).maxLength(50).optional(),
  skillBankSkillIds: vine.array(vine.number().positive()).distinct().maxLength(100).optional(),
  prerequisiteClassIds: vine.array(vine.number().positive()).distinct().maxLength(50).optional(),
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

export const storeCurriculumClassPrerequisiteValidator = vine.create({
  prerequisiteClassId: vine.number().positive(),
})
