import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { CurriculumClassLessonSchema } from '#database/schema'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassLessonActivity from '#models/curriculum_class_lesson_activity'

/** A lesson planned for a library class, kept in order by `position`. */
export default class CurriculumClassLesson extends CurriculumClassLessonSchema {
  @belongsTo(() => CurriculumClass, { foreignKey: 'curriculumClassId' })
  declare curriculumClass: BelongsTo<typeof CurriculumClass>

  @hasMany(() => CurriculumClassLessonActivity, {
    foreignKey: 'curriculumClassLessonId',
    onQuery: (query) => query.orderBy('position'),
  })
  declare activities: HasMany<typeof CurriculumClassLessonActivity>
}
