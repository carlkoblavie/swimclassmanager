import { belongsTo, hasMany, manyToMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, ManyToMany } from '@adonisjs/lucid/types/relations'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { CurriculumClassSchema } from '#database/schema'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassLesson from '#models/curriculum_class_lesson'
import CurriculumStageClass from '#models/curriculum_stage_class'
import Organisation from '#models/organisation'
import SkillBankSkill from '#models/skill_bank_skill'

export const CLASS_NAME_TAKEN = 'A class with this name already exists in the library.'

export default class CurriculumClass extends CurriculumClassSchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>

  @hasMany(() => CurriculumStageClass, { foreignKey: 'curriculumClassId' })
  declare placements: HasMany<typeof CurriculumStageClass>

  @hasMany(() => CurriculumClassGoal, {
    foreignKey: 'curriculumClassId',
    onQuery: (query) => query.orderBy('position'),
  })
  declare goals: HasMany<typeof CurriculumClassGoal>

  @hasMany(() => CurriculumClassLesson, {
    foreignKey: 'curriculumClassId',
    onQuery: (query) => query.orderBy('position'),
  })
  declare lessons: HasMany<typeof CurriculumClassLesson>

  @manyToMany(() => SkillBankSkill, {
    pivotTable: 'curriculum_class_skills',
    pivotForeignKey: 'curriculum_class_id',
    pivotRelatedForeignKey: 'skill_bank_skill_id',
    pivotTimestamps: true,
  })
  declare skills: ManyToMany<typeof SkillBankSkill>

  @manyToMany(() => CurriculumClass, {
    pivotTable: 'curriculum_class_prerequisites',
    pivotForeignKey: 'curriculum_class_id',
    pivotRelatedForeignKey: 'prerequisite_class_id',
    pivotTimestamps: true,
  })
  declare prerequisites: ManyToMany<typeof CurriculumClass>

  /** Library names are unique per organisation, ignoring case. `name` must already be trimmed. */
  static async nameTaken(
    organisationId: number,
    name: string,
    options: { exceptId?: number; trx?: TransactionClientContract } = {}
  ) {
    return (await CurriculumClass.findByName(organisationId, name, options)) !== null
  }

  /** The library class with this name, ignoring case. `name` must already be trimmed. */
  static async findByName(
    organisationId: number,
    name: string,
    options: { exceptId?: number; trx?: TransactionClientContract } = {}
  ) {
    const query = CurriculumClass.query({ client: options.trx })
      .where('organisationId', organisationId)
      .whereRaw('lower(name) = ?', [name.toLowerCase()])
    if (options.exceptId) {
      query.whereNot('id', options.exceptId)
    }
    return query.first()
  }
}
