import { DateTime } from 'luxon'
import Enrollment from '#models/enrollment'
import EnrollmentException from '#exceptions/enrollment_exception'
import { EnrollmentStatus } from '#values/enrollment_status'

export type PauseInput = {
  enrollmentId: number
  reason?: string | null
  // ISO date; optional and only a reminder.
  resumeOn?: string | null
}

/**
 * Pausing keeps a learner's enrolment status, plan, stages, credits and debt, but takes them off
 * registers and the Dashboard until an administrator resumes them. Shared by the website and the
 * agent tools.
 */
export default class EnrollmentPauseService {
  async pause(schoolId: number, input: PauseInput): Promise<Enrollment> {
    const enrollment = await Enrollment.query()
      .where('id', input.enrollmentId)
      .where('schoolId', schoolId)
      .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
      .first()
    if (!enrollment) {
      throw new EnrollmentException('Choose a learner who is enrolled at this school.')
    }
    const resumeOn = input.resumeOn ? DateTime.fromISO(input.resumeOn) : null
    if (resumeOn && (!resumeOn.isValid || resumeOn < DateTime.now().startOf('day'))) {
      throw new EnrollmentException('Choose a return date from today onwards.')
    }
    return enrollment
      .merge({
        pausedAt: enrollment.pausedAt ?? DateTime.now(),
        pauseReason: input.reason?.trim() || null,
        resumeOn,
      })
      .save()
  }

  async resume(schoolId: number, enrollmentId: number): Promise<Enrollment> {
    const enrollment = await Enrollment.query()
      .where('id', enrollmentId)
      .where('schoolId', schoolId)
      .first()
    if (!enrollment) {
      throw new EnrollmentException('Choose a learner who is enrolled at this school.')
    }
    return enrollment.merge({ pausedAt: null, pauseReason: null, resumeOn: null }).save()
  }
}
