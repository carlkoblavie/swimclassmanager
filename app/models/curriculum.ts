import { beforeCreate, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { CurriculumSchema } from '#database/schema'
import CurriculumStage from '#models/curriculum_stage'
import Organisation from '#models/organisation'

export type CurriculumStatus = 'draft' | 'published'

export default class Curriculum extends CurriculumSchema {
  declare status: CurriculumStatus

  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>

  @hasMany(() => CurriculumStage, { onQuery: (query) => query.orderBy('position') })
  declare stages: HasMany<typeof CurriculumStage>

  /** A new curriculum goes last in its organisation's order, unless given a place. */
  @beforeCreate()
  static async placeLast(curriculum: Curriculum) {
    if (curriculum.position) {
      return
    }
    const last = await Curriculum.query({ client: curriculum.$trx })
      .where('organisationId', curriculum.organisationId)
      .max('position as top')
      .first()
    curriculum.position = Number(last?.$extras.top ?? 0) + 1
  }
}
