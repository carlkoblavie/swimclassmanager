import { beforeCreate, belongsTo, column, hasMany, manyToMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, ManyToMany } from '@adonisjs/lucid/types/relations'
import { ClassLessonSchema } from '#database/schema'
import SwimmingClass from '#models/swimming_class'
import LessonActivity from '#models/lesson_activity'
import Enrollment from '#models/enrollment'
import Membership from '#models/membership'
import Term from '#models/term'
import LessonPlanReview from '#models/lesson_plan_review'

export default class ClassLesson extends ClassLessonSchema {
  // A make-up lesson, for children who bought mid-cycle: counts against their plan but not the
  // class's or Level's lessons per cycle. SQLite stores booleans as 0/1.
  @column({
    consume: (value) => Boolean(value),
    prepare: (value: boolean) => (value ? 1 : 0),
  })
  declare isMakeup: boolean

  /**
   * A lesson saved without its cycle takes the school's cycle covering its date (else its
   * class's old cycle), the rule the 1795800000022 backfill applied to existing lessons.
   */
  @beforeCreate()
  static async fillCycle(lesson: ClassLesson) {
    if (lesson.termId) {
      return
    }
    const day = lesson.date.toISODate()!
    const client = lesson.$trx ? { client: lesson.$trx } : {}
    const swimmingClass = await SwimmingClass.findOrFail(lesson.swimmingClassId, client)
    const term = await Term.query(client)
      .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', swimmingClass.schoolId))
      .where('startsOn', '<=', day)
      .where('endsOn', '>=', day)
      .orderBy('startsOn')
      .first()
    lesson.termId = term?.id ?? swimmingClass.termId
  }

  @belongsTo(() => SwimmingClass)
  declare swimmingClass: BelongsTo<typeof SwimmingClass>

  /** The cycle this lesson runs in. A plan's usage counts the lessons of its own cycle. */
  @belongsTo(() => Term)
  declare term: BelongsTo<typeof Term>

  /** The lesson's own coach; without one the lesson follows its stage's lead instructor. */
  @belongsTo(() => Membership, { foreignKey: 'coachMembershipId' })
  declare coach: BelongsTo<typeof Membership>

  /** Who submitted the plan for review, and who last approved or sent it back. */
  @belongsTo(() => Membership, { foreignKey: 'planSubmittedByMembershipId' })
  declare planSubmittedBy: BelongsTo<typeof Membership>

  @belongsTo(() => Membership, { foreignKey: 'planReviewedByMembershipId' })
  declare planReviewedBy: BelongsTo<typeof Membership>

  /** Who wrote the post-lesson debrief. */
  @belongsTo(() => Membership, { foreignKey: 'debriefByMembershipId' })
  declare debriefBy: BelongsTo<typeof Membership>

  /** The plan's review log, oldest first. */
  @hasMany(() => LessonPlanReview)
  declare planReviews: HasMany<typeof LessonPlanReview>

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
