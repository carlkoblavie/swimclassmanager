import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { SchoolSkillBankFamilySchema } from '#database/schema'
import Organisation from '#models/organisation'

export default class SchoolSkillBankFamily extends SchoolSkillBankFamilySchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>
}
