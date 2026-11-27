import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumStageClassSchema } from '#database/schema'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'

/** A library class placed in one stage of one curriculum. */
export default class CurriculumStageClass extends CurriculumStageClassSchema {
  @belongsTo(() => Curriculum)
  declare curriculum: BelongsTo<typeof Curriculum>

  @belongsTo(() => CurriculumStage, { foreignKey: 'curriculumStageId' })
  declare stage: BelongsTo<typeof CurriculumStage>

  @belongsTo(() => CurriculumClass, { foreignKey: 'curriculumClassId' })
  declare curriculumClass: BelongsTo<typeof CurriculumClass>
}
