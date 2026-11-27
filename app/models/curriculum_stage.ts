import { belongsTo, hasMany, manyToMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, ManyToMany } from '@adonisjs/lucid/types/relations'
import { CurriculumStageSchema } from '#database/schema'
import Curriculum from '#models/curriculum'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SkillBankSkill from '#models/skill_bank_skill'

export default class CurriculumStage extends CurriculumStageSchema {
  @belongsTo(() => Curriculum)
  declare curriculum: BelongsTo<typeof Curriculum>

  @hasMany(() => CurriculumStageClass, {
    foreignKey: 'curriculumStageId',
    onQuery: (query) => query.orderBy('position'),
  })
  declare placements: HasMany<typeof CurriculumStageClass>

  /** "Skills to cover": read the order from `$extras.pivot_position`. */
  @manyToMany(() => SkillBankSkill, {
    pivotTable: 'curriculum_stage_skills',
    pivotForeignKey: 'curriculum_stage_id',
    pivotRelatedForeignKey: 'skill_bank_skill_id',
    pivotColumns: ['position'],
    pivotTimestamps: true,
  })
  declare skills: ManyToMany<typeof SkillBankSkill>
}
