import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumStageSchema } from '#database/schema'
import Curriculum from '#models/curriculum'

export default class CurriculumStage extends CurriculumStageSchema {
  @belongsTo(() => Curriculum)
  declare curriculum: BelongsTo<typeof Curriculum>
}
