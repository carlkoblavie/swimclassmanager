import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { EnrollmentPlanSchema } from '#database/schema'
import Enrollment from '#models/enrollment'
import Term from '#models/term'
import Plan from '#models/plan'

export default class EnrollmentPlan extends EnrollmentPlanSchema {
  @belongsTo(() => Enrollment)
  declare enrollment: BelongsTo<typeof Enrollment>

  @belongsTo(() => Term)
  declare term: BelongsTo<typeof Term>

  @belongsTo(() => Plan)
  declare plan: BelongsTo<typeof Plan>
}
