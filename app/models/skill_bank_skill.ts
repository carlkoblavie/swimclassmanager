import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { SkillBankSkillSchema } from '#database/schema'
import Organisation from '#models/organisation'

export default class SkillBankSkill extends SkillBankSkillSchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>
}
