import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Learner from '#models/learner'
import LearnerAssessment from '#models/learner_assessment'
import Term from '#models/term'
import EnrollmentException from '#exceptions/enrollment_exception'
import { learnerCurrentStage, nextStageOf } from '#services/learner_progress_service'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'

export type PlacementDecision = 'advance' | 'repeat'

/**
 * The head coach confirms a teacher's end-of-cycle assessment: advancing moves the learner to
 * their next stage now; repeating keeps them where they are. Shared by the website and the agent
 * tools. Returns a sentence saying what happened.
 */
export default class StagePlacementService {
  async confirm(input: {
    schoolId: number
    membershipId: number
    learnerId: number
    termId: number
    decision: PlacementDecision
  }): Promise<string> {
    const learner = await Learner.query()
      .where('id', input.learnerId)
      .whereHas('enrollments', (enrollmentQuery) =>
        enrollmentQuery.where('schoolId', input.schoolId)
      )
      .first()
    const term = await Term.query()
      .where('id', input.termId)
      .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', input.schoolId))
      .first()
    if (!learner || !term) {
      throw new EnrollmentException('Choose a learner and cycle at this school.')
    }
    const stage = await learnerCurrentStage(input.schoolId, learner.id)
    const assessment = stage
      ? await LearnerAssessment.query()
          .where('learnerId', learner.id)
          .where('termId', term.id)
          .where('levelStageId', stage.levelStageId)
          .whereNotNull('submittedAt')
          .first()
      : null
    if (!stage || !assessment) {
      throw new EnrollmentException('The teacher has not sent scores for this stage yet.')
    }
    if (assessment.confirmedAt) {
      throw new EnrollmentException('This assessment is already confirmed.')
    }
    const next = input.decision === 'advance' ? await nextStageOf(stage) : null
    await db.transaction(async (trx) => {
      const now = DateTime.now()
      if (input.decision === 'advance') {
        stage.useTransaction(trx)
        stage.status = EnrollmentStageStatus.COMPLETED
        stage.completedAt = now
        await stage.save()
        if (next) {
          next.useTransaction(trx)
          next.status = EnrollmentStageStatus.CURRENT
          next.startedAt = now
          await next.save()
        }
      }
      assessment.useTransaction(trx)
      assessment.decision = input.decision
      assessment.nextLevelStageId =
        input.decision === 'advance' ? (next?.levelStageId ?? null) : stage.levelStageId
      assessment.confirmedAt = now
      assessment.confirmedByMembershipId = input.membershipId
      await assessment.save()
    })
    if (input.decision === 'repeat') {
      return `${learner.firstName} stays in ${stage.levelStage.name}.`
    }
    return next
      ? `${learner.firstName} moves on to ${next.levelStage.name}.`
      : `${learner.firstName} has finished ${stage.levelStage.level?.name ?? 'the level'}.`
  }
}
