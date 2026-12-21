import { beforeCreate, belongsTo, hasMany, scope } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import { randomUUID } from 'node:crypto'
import { LevelSchema } from '#database/schema'
import Curriculum from '#models/curriculum'
import LevelStage from '#models/level_stage'
import Plan from '#models/plan'
import Program from '#models/program'
import SchoolLevelSetting from '#models/school_level_setting'
import SwimmingClass from '#models/swimming_class'

export default class Level extends LevelSchema {
  @beforeCreate()
  static assignPublicId(level: Level) {
    if (!level.publicId) {
      level.publicId = randomUUID()
    }
  }

  @belongsTo(() => Program)
  declare program: BelongsTo<typeof Program>

  @belongsTo(() => Curriculum)
  declare curriculum: BelongsTo<typeof Curriculum>

  @hasMany(() => LevelStage)
  declare stages: HasMany<typeof LevelStage>

  @hasMany(() => SchoolLevelSetting)
  declare schoolLevelSettings: HasMany<typeof SchoolLevelSetting>

  @hasMany(() => Plan)
  declare plans: HasMany<typeof Plan>

  /** Levels whose Program belongs to the organisation. */
  static forOrganisation = scope((query, organisationId: number) => {
    // `scope` types the builder for any model, which cannot see Level's relations.
    const levels = query as unknown as ModelQueryBuilderContract<typeof Level>
    levels.whereHas('program', (programQuery) =>
      programQuery.where('organisationId', organisationId)
    )
  })

  @hasMany(() => SwimmingClass)
  declare swimmingClasses: HasMany<typeof SwimmingClass>
}
