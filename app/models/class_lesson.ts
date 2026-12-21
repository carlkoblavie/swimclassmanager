import { belongsTo, hasMany, manyToMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, ManyToMany } from '@adonisjs/lucid/types/relations'
import { ClassLessonSchema } from '#database/schema'
import SwimmingClass from '#models/swimming_class'
import LessonActivity from '#models/lesson_activity'
import Enrollment from '#models/enrollment'
import Membership from '#models/membership'
import Term from '#models/term'

export default class ClassLesson extends ClassLessonSchema {
  @belongsTo(() => SwimmingClass)
  declare swimmingClass: BelongsTo<typeof SwimmingClass>

  /** The cycle this lesson runs in. A plan's usage counts the lessons of its own cycle. */
  @belongsTo(() => Term)
  declare term: BelongsTo<typeof Term>

  /** The lesson's own coach; without one the lesson follows its stage's lead instructor. */
  @belongsTo(() => Membership, { foreignKey: 'coachMembershipId' })
  declare coach: BelongsTo<typeof Membership>

  @hasMany(() => LessonActivity)
  declare lessonActivities: HasMany<typeof LessonActivity>

  @manyToMany(() => Enrollment, {
    pivotTable: 'enrollment_lessons',
    pivotForeignKey: 'class_lesson_id',
    pivotRelatedForeignKey: 'enrollment_id',
    pivotTimestamps: true,
  })
  declare enrollments: ManyToMany<typeof Enrollment>
}
