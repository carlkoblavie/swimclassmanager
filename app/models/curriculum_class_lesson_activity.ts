import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { CurriculumClassLessonActivitySchema } from '#database/schema'
import CurriculumClassLesson from '#models/curriculum_class_lesson'
import SchoolActivity from '#models/school_activity'

/** An Activity Bank activity placed in a lesson, kept in order by `position`. */
export default class CurriculumClassLessonActivity extends CurriculumClassLessonActivitySchema {
  @belongsTo(() => CurriculumClassLesson, { foreignKey: 'curriculumClassLessonId' })
  declare lesson: BelongsTo<typeof CurriculumClassLesson>

  @belongsTo(() => SchoolActivity, { foreignKey: 'schoolActivityId' })
  declare schoolActivity: BelongsTo<typeof SchoolActivity>
}
