import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { LearnerReflectionSchema } from '#database/schema'
import ClassLesson from '#models/class_lesson'
import Learner from '#models/learner'

/** A teacher's note on one learner after one lesson: strong points, weak points, next focus. */
export default class LearnerReflection extends LearnerReflectionSchema {
  @belongsTo(() => ClassLesson)
  declare classLesson: BelongsTo<typeof ClassLesson>

  @belongsTo(() => Learner)
  declare learner: BelongsTo<typeof Learner>
}
