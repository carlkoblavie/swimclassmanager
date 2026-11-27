import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumClassGoalSchema } from '#database/schema'
import CurriculumClass from '#models/curriculum_class'

/** An assessment goal of a library class, kept in order by `position`. */
export default class CurriculumClassGoal extends CurriculumClassGoalSchema {
  @belongsTo(() => CurriculumClass, { foreignKey: 'curriculumClassId' })
  declare curriculumClass: BelongsTo<typeof CurriculumClass>
}
