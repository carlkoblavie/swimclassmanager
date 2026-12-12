import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { SchoolActivityTagSchema } from '#database/schema'
import Organisation from '#models/organisation'

export default class SchoolActivityTag extends SchoolActivityTagSchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>
}
