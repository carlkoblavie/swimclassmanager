import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { SchoolActivityTagSchema } from '#database/schema'
import School from '#models/school'

export default class SchoolActivityTag extends SchoolActivityTagSchema {
  @belongsTo(() => School)
  declare school: BelongsTo<typeof School>
}
