import { LearnerAssessmentSchema } from '#database/schema'

/** End-of-cycle skill scores for a learner's stage, then the head coach's decision. */
export default class LearnerAssessment extends LearnerAssessmentSchema {
  /** Scores keyed by level stage skill id, each 0 to 2. */
  scoreMap(): Record<string, number> {
    try {
      const parsed = JSON.parse(this.scores) as unknown
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
    } catch {
      return {}
    }
  }
}
