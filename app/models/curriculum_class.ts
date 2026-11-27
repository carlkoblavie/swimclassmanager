import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { CurriculumClassSchema } from '#database/schema'
import CurriculumStageClass from '#models/curriculum_stage_class'
import Organisation from '#models/organisation'

export const CLASS_NAME_TAKEN = 'A class with this name already exists in the library.'

export default class CurriculumClass extends CurriculumClassSchema {
  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>

  @hasMany(() => CurriculumStageClass, { foreignKey: 'curriculumClassId' })
  declare placements: HasMany<typeof CurriculumStageClass>

  /** Library names are unique per organisation, ignoring case. `name` must already be trimmed. */
  static async nameTaken(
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
    return (await query.first()) !== null
  }
}
