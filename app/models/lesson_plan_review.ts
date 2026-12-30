import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { LessonPlanReviewSchema } from '#database/schema'
import Membership from '#models/membership'

/** One step in a lesson plan's review: submitted, approved, sent back or reopened by an edit. */
export default class LessonPlanReview extends LessonPlanReviewSchema {
  @belongsTo(() => Membership)
  declare membership: BelongsTo<typeof Membership>
}
