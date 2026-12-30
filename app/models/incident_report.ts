import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { IncidentReportSchema } from '#database/schema'
import ClassLesson from '#models/class_lesson'
import Learner from '#models/learner'
import Membership from '#models/membership'

/** Something that happened at a lesson, reported by staff and reviewed by an admin or head coach. */
export default class IncidentReport extends IncidentReportSchema {
  @belongsTo(() => ClassLesson)
  declare classLesson: BelongsTo<typeof ClassLesson>

  @belongsTo(() => Learner)
  declare learner: BelongsTo<typeof Learner>

  @belongsTo(() => Membership, { foreignKey: 'reportedByMembershipId' })
  declare reportedBy: BelongsTo<typeof Membership>
}
