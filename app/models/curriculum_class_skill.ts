import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumClassSkillSchema } from '#database/schema'
import CurriculumClass from '#models/curriculum_class'
import SkillBankSkill from '#models/skill_bank_skill'

/** A Skill Bank skill covered by a library class. */
export default class CurriculumClassSkill extends CurriculumClassSkillSchema {
  @belongsTo(() => CurriculumClass, { foreignKey: 'curriculumClassId' })
  declare curriculumClass: BelongsTo<typeof CurriculumClass>

  @belongsTo(() => SkillBankSkill, { foreignKey: 'skillBankSkillId' })
  declare skillBankSkill: BelongsTo<typeof SkillBankSkill>
}
