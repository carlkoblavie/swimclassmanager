import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { CurriculumStageSchema } from '#database/schema'
import Curriculum from '#models/curriculum'
import CurriculumStageClass from '#models/curriculum_stage_class'

export default class CurriculumStage extends CurriculumStageSchema {
  @belongsTo(() => Curriculum)
  declare curriculum: BelongsTo<typeof Curriculum>

  @hasMany(() => CurriculumStageClass, {
    foreignKey: 'curriculumStageId',
    onQuery: (query) => query.orderBy('position'),
  })
  declare placements: HasMany<typeof CurriculumStageClass>
}
