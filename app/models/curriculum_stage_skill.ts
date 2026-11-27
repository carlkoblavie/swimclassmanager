import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumStageSkillSchema } from '#database/schema'
import CurriculumStage from '#models/curriculum_stage'
import SkillBankSkill from '#models/skill_bank_skill'

/** A Skill Bank skill a stage should cover, in the stage's order. */
export default class CurriculumStageSkill extends CurriculumStageSkillSchema {
  @belongsTo(() => CurriculumStage, { foreignKey: 'curriculumStageId' })
  declare stage: BelongsTo<typeof CurriculumStage>

  @belongsTo(() => SkillBankSkill, { foreignKey: 'skillBankSkillId' })
  declare skillBankSkill: BelongsTo<typeof SkillBankSkill>
}
