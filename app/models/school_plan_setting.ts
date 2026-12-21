import { belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { SchoolPlanSettingSchema } from '#database/schema'
import School from '#models/school'
import Plan from '#models/plan'

export default class SchoolPlanSetting extends SchoolPlanSettingSchema {
  // SQLite stores booleans as 0/1; coerce so reads are real booleans and
  // writes bind an integer (better-sqlite3 cannot bind a JS boolean).
  @column({
    consume: (value) => Boolean(value),
    prepare: (value: boolean) => (value ? 1 : 0),
  })
  declare available: boolean

  @belongsTo(() => School)
  declare school: BelongsTo<typeof School>

  @belongsTo(() => Plan)
  declare plan: BelongsTo<typeof Plan>
}
