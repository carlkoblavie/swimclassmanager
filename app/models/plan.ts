import { beforeCreate, belongsTo, column, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { randomUUID } from 'node:crypto'
import { PlanSchema } from '#database/schema'
import Organisation from '#models/organisation'
import Level from '#models/level'
import SchoolPlanSetting from '#models/school_plan_setting'

export default class Plan extends PlanSchema {
  @beforeCreate()
  static assignPublicId(plan: Plan) {
    if (!plan.publicId) {
      plan.publicId = randomUUID()
    }
  }

  // SQLite stores booleans as 0/1; coerce so reads are real booleans and
  // writes bind an integer (better-sqlite3 cannot bind a JS boolean).
  @column({
    consume: (value) => Boolean(value),
    prepare: (value: boolean) => (value ? 1 : 0),
  })
  declare isActive: boolean

  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>

  @belongsTo(() => Level)
  declare level: BelongsTo<typeof Level>

  @hasMany(() => SchoolPlanSetting)
  declare schoolPlanSettings: HasMany<typeof SchoolPlanSetting>
}
