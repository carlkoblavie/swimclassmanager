import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumSchema } from '#database/schema'
import Organisation from '#models/organisation'

export type CurriculumStatus = 'draft' | 'published'

export default class Curriculum extends CurriculumSchema {
  declare status: CurriculumStatus

  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>
}
