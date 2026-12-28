import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { LessonPhaseSchema } from '#database/schema'
import Organisation from '#models/organisation'

export default class LessonPhase extends LessonPhaseSchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>
}
