import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumClassPrerequisiteSchema } from '#database/schema'
import CurriculumClass from '#models/curriculum_class'

/** A library class that should be done before another one. */
export default class CurriculumClassPrerequisite extends CurriculumClassPrerequisiteSchema {
  @belongsTo(() => CurriculumClass, { foreignKey: 'curriculumClassId' })
  declare curriculumClass: BelongsTo<typeof CurriculumClass>

  @belongsTo(() => CurriculumClass, { foreignKey: 'prerequisiteClassId' })
  declare prerequisite: BelongsTo<typeof CurriculumClass>
}
