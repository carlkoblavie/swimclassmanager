/** Where a lesson plan is in review: instructors edit drafts, then submit them for approval. */
export const LessonPlanStatus = {
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  APPROVED: 'approved',
} as const

export type LessonPlanStatus = (typeof LessonPlanStatus)[keyof typeof LessonPlanStatus]

/** A step in a plan's review log. */
export const LessonPlanReviewAction = {
  SUBMITTED: 'submitted',
  APPROVED: 'approved',
  SENT_BACK: 'sent_back',
  REOPENED: 'reopened',
} as const

export type LessonPlanReviewAction =
  (typeof LessonPlanReviewAction)[keyof typeof LessonPlanReviewAction]
