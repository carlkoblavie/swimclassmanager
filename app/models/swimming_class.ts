import { DateTime } from 'luxon'
import { belongsTo, hasMany, scope } from '@adonisjs/lucid/orm'
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { SwimmingClassSchema } from '#database/schema'
import School from '#models/school'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import ClassLesson from '#models/class_lesson'
import ClassSkill from '#models/class_skill'
import Enrollment from '#models/enrollment'
import Term from '#models/term'
import CurriculumClass from '#models/curriculum_class'

export default class SwimmingClass extends SwimmingClassSchema {
  @belongsTo(() => Term)
  declare term: BelongsTo<typeof Term>

  @belongsTo(() => School)
  declare school: BelongsTo<typeof School>

  @belongsTo(() => Level)
  declare level: BelongsTo<typeof Level>

  /** The curriculum class this scheduled class is an instance of. */
  @belongsTo(() => CurriculumClass)
  declare curriculumClass: BelongsTo<typeof CurriculumClass>

  @belongsTo(() => LevelStage)
  declare levelStage: BelongsTo<typeof LevelStage>

  // Legacy until release 3: prerequisites now come from the curriculum class.
  @belongsTo(() => LevelStage, { foreignKey: 'prerequisiteStageId' })
  declare prerequisiteStage: BelongsTo<typeof LevelStage>

  // Legacy until release 3: a class's skills now come from the curriculum class.
  @hasMany(() => ClassSkill)
  declare classSkills: HasMany<typeof ClassSkill>

  @hasMany(() => Enrollment)
  declare enrollments: HasMany<typeof Enrollment>

  @hasMany(() => ClassLesson)
  declare lessons: HasMany<typeof ClassLesson>

  /**
   * Preload the curriculum class this class runs, with the content class displays read live
   * from it (name, objective, goals, skills, prerequisites). Every query feeding
   * `SwimmingClassTransformer` applies it.
   */
  static withCurriculumContent = scope((scopeQuery) => {
    const query = scopeQuery as ModelQueryBuilderContract<typeof SwimmingClass>
    query.preload('curriculumClass', (curriculumClassQuery) =>
      curriculumClassQuery.withScopes((scopes) => scopes.withContent())
    )
  })

  get isCancelled(): boolean {
    return this.cancelledAt !== null
  }

  cancel() {
    this.cancelledAt = DateTime.now()
  }
}
