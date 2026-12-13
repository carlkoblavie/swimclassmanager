import vine from '@vinejs/vine'
import type { FieldContext } from '@vinejs/vine/types'
import db from '@adonisjs/lucid/services/db'
import { LevelAudience } from '#values/level_audience'

// uniqueProgramName — rejects a name that already exists in the same
// organisation (case-insensitive), excluding the program being edited when
// `programId` meta is present.
async function uniqueProgramName(value: unknown, _options: undefined, field: FieldContext) {
  if (typeof value !== 'string') {
    return
  }

  const excludeId = field.meta.programId as number | undefined
  const organisationId = field.meta.organisationId as number
  const query = db
    .from('programs')
    .where('organisation_id', organisationId)
    .whereRaw('lower(name) = ?', [value.trim().toLowerCase()])
  if (excludeId) {
    query.whereNot('id', excludeId)
  }

  const existing = await query.first()
  if (existing) {
    field.report('A program with this name already exists', 'program.uniqueName', field)
  }
}

const uniqueProgramNameRule = vine.createRule(uniqueProgramName)

const levelObject = {
  name: vine.string().trim().minLength(1).maxLength(120),
  ageGroup: vine.string().trim().minLength(1).maxLength(80),
  description: vine.string().trim().minLength(1).maxLength(2000),
  defaultFee: vine.number().min(0).decimal([0, 2]), // cedis; converted to minor units in the service
  classesCount: vine.number().withoutDecimals().positive(),
  audience: vine.enum([LevelAudience.CHILD, LevelAudience.ADULT]),
  curriculumId: vine.number().withoutDecimals().positive().nullable().optional(),
  stageCount: vine.number().withoutDecimals().positive().nullable().optional(),
}

export const storeProgramValidator = vine.withMetaData<{ organisationId: number }>().create({
  name: vine.string().trim().minLength(1).maxLength(120).use(uniqueProgramNameRule()),
  description: vine.string().trim().minLength(1).maxLength(2000),
  levels: vine.array(vine.object(levelObject)).minLength(1),
})

export const updateProgramValidator = vine
  .withMetaData<{ programId: number; organisationId: number }>()
  .create({
    name: vine.string().trim().minLength(1).maxLength(120).use(uniqueProgramNameRule()),
    description: vine.string().trim().minLength(1).maxLength(2000),
    levels: vine.array(vine.object({ id: vine.number().optional(), ...levelObject })).minLength(1),
  })

/** The Programs page's query string: the term and the tree node shown on the right. */
export const programSelectionValidator = vine.create({
  termId: vine.number().positive().withoutDecimals().optional(),
  programId: vine.number().positive().withoutDecimals().optional(),
  levelId: vine.number().positive().withoutDecimals().optional(),
  // A Level stage id.
  stageId: vine.number().positive().withoutDecimals().optional(),
  // A curriculum class id, shown within its Level (needs levelId).
  classId: vine.number().positive().withoutDecimals().optional(),
  // On a class: the lesson to focus, or to open for editing.
  lessonId: vine.number().positive().withoutDecimals().optional(),
  editLessonId: vine.number().positive().withoutDecimals().optional(),
})
