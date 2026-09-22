export const LessonActivityCategoryPurpose = {
  WARM_UP: 1,
  START: 2,
  CORE_SKILLS: 3,
  DRILLS: 4,
  CHALLENGE: 5,
  CONCLUSION: 6,
} as const

export type LessonActivityCategoryPurpose =
  (typeof LessonActivityCategoryPurpose)[keyof typeof LessonActivityCategoryPurpose]

export const LESSON_ACTIVITY_CATEGORY_PURPOSE_VALUES = Object.values(LessonActivityCategoryPurpose)

export function lessonActivityCategoryPurposeLabel(value: LessonActivityCategoryPurpose): string {
  switch (value) {
    case LessonActivityCategoryPurpose.WARM_UP:
      return 'Warm-up'
    case LessonActivityCategoryPurpose.START:
      return 'Start'
    case LessonActivityCategoryPurpose.CORE_SKILLS:
      return 'Core skills'
    case LessonActivityCategoryPurpose.DRILLS:
      return 'Drills'
    case LessonActivityCategoryPurpose.CHALLENGE:
      return 'Challenge'
    case LessonActivityCategoryPurpose.CONCLUSION:
      return 'Conclusion'
    default:
      return 'Core skills'
  }
}
