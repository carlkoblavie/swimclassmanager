import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { SchoolAgeGroupSchema } from '#database/schema'
import Organisation from '#models/organisation'

export default class SchoolAgeGroup extends SchoolAgeGroupSchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>
}
