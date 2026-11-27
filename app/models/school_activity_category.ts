import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { SchoolActivityCategorySchema } from '#database/schema'
import Organisation from '#models/organisation'
import SchoolActivity from '#models/school_activity'

export default class SchoolActivityCategory extends SchoolActivityCategorySchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>

  @hasMany(() => SchoolActivity)
  declare activities: HasMany<typeof SchoolActivity>
}
