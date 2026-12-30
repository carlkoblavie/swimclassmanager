/** Where a lesson plan is in review: instructors edit drafts, then submit them for approval. */
export const LessonPlanStatus = {
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  APPROVED: 'approved',
} as const

export type LessonPlanStatus = (typeof LessonPlanStatus)[keyof typeof LessonPlanStatus]
