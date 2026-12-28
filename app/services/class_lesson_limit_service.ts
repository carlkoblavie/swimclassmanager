import type CurriculumClass from '#models/curriculum_class'
import SwimmingClass from '#models/swimming_class'

export default class ClassLessonLimitService {
  /** Applies a curriculum class's number of lessons to its live classes in every school. */
  async syncForCurriculumClass(curriculumClass: CurriculumClass) {
    if (curriculumClass.lessonsCount === null) {
      return
    }
    await SwimmingClass.query()
      .where('curriculumClassId', curriculumClass.id)
      .whereNull('cancelledAt')
      .update({ maxLessons: curriculumClass.lessonsCount })
  }
}
