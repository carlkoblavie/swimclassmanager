import db from '@adonisjs/lucid/services/db'
import EnrollmentException from '#exceptions/enrollment_exception'
import Enrollment from '#models/enrollment'
import ClassLesson from '#models/class_lesson'
import Learner from '#models/learner'
import Purchase from '#models/purchase'
import Signup from '#models/signup'
import SwimmingClass from '#models/swimming_class'
import type School from '#models/school'
import { EnrollmentStatus } from '#values/enrollment_status'
import { PaymentStatus } from '#values/payment_status'
import { PurchaseStatus } from '#values/purchase_status'
import { DateTime } from 'luxon'
import type { Infer } from '@vinejs/vine/types'
import type { placeLearnersValidator, withdrawLearnerValidator } from '#validators/enrolment'

type PlaceLearnersInput = Infer<typeof placeLearnersValidator>
type WithdrawLearnerInput = Infer<typeof withdrawLearnerValidator>

export default class LearnerEnrolmentService {
  async placeLearners(school: School, input: PlaceLearnersInput): Promise<number> {
    return db.transaction(async (trx) => {
      const swimmingClass = await SwimmingClass.query({ client: trx })
        .where('id', input.swimmingClassId)
        .where('schoolId', school.id)
        .whereNull('cancelledAt')
        .preload('level')
        .preload('curriculumClass', (curriculumClassQuery) =>
          curriculumClassQuery.preload('prerequisites', (prerequisiteQuery) =>
            prerequisiteQuery.orderBy('name')
          )
        )
        .preload('term')
        .first()

      if (!swimmingClass || !swimmingClass.term || !swimmingClass.termId) {
        throw new EnrollmentException('Choose an active class with a swim year.')
      }
      const termId = swimmingClass.termId

      const enrollments = await Enrollment.query({ client: trx })
        .where('schoolId', school.id)
        .where('swimYearId', swimmingClass.term.swimYearId)
        .where('termId', termId)
        .whereIn('learnerId', input.learnerIds)
        .where((enrollmentQuery) =>
          enrollmentQuery
            .where('status', EnrollmentStatus.ACTIVE)
            .orWhereHas('termPayments', (paymentQuery) =>
              paymentQuery
                .where('termId', termId)
                .where((termPaymentQuery) =>
                  termPaymentQuery
                    .where('status', PaymentStatus.PARTIAL)
                    .orWhere((amountQuery) =>
                      amountQuery
                        .where('amountPaid', '>', 0)
                        .whereColumn('amountPaid', '<', 'amount')
                    )
                )
            )
        )
        .forUpdate()

      if (enrollments.length !== input.learnerIds.length) {
        throw new EnrollmentException('Select only paid or part-paid learners awaiting placement.')
      }

      // A learner meets a prerequisite with an active enrolment, at this school, in a class
      // instance (not cancelled) that runs the prerequisite curriculum class. The enrolments
      // being placed now do not count: moving one out of A must not clear A for its own move.
      const unmet: string[] = []
      for (const prerequisite of swimmingClass.curriculumClass.prerequisites) {
        const clearedLearnerIds = await Enrollment.query({ client: trx })
          .where('schoolId', school.id)
          .whereIn('learnerId', input.learnerIds)
          .whereNotIn(
            'id',
            enrollments.map((enrollment) => enrollment.id)
          )
          .where('status', EnrollmentStatus.ACTIVE)
          .whereHas('swimmingClass', (classQuery) =>
            classQuery
              .where('schoolId', school.id)
              .where('curriculumClassId', prerequisite.id)
              .whereNull('cancelledAt')
          )
          .distinct('learnerId')

        if (clearedLearnerIds.length !== input.learnerIds.length) {
          unmet.push(prerequisite.name)
        }
      }
      if (unmet.length > 0) {
        throw new EnrollmentException(
          `Learners must clear ${listNames(unmet)} before joining this class.`
        )
      }

      const occupied = await Enrollment.query({ client: trx })
        .where('schoolId', school.id)
        .where('swimYearId', swimmingClass.term.swimYearId)
        .where('termId', swimmingClass.termId)
        .where('swimmingClassId', swimmingClass.id)
        .where('status', EnrollmentStatus.ACTIVE)
        .whereNotIn(
          'id',
          enrollments.map((enrollment) => enrollment.id)
        )
        .count('* as total')
      const occupiedCount = Number(occupied[0].$extras.total)
      const capacity = swimmingClass.level?.capacity

      if (
        capacity !== null &&
        capacity !== undefined &&
        occupiedCount + enrollments.length > capacity
      ) {
        throw new EnrollmentException('There are not enough places in this class.')
      }

      if (
        input.startDate < swimmingClass.term.startsOn ||
        input.startDate > swimmingClass.term.endsOn
      ) {
        throw new EnrollmentException('The start date must be within the class term.')
      }

      const availableLessons = await ClassLesson.query({ client: trx })
        .where('swimmingClassId', swimmingClass.id)
        .where('date', '>=', input.startDate.toISODate()!)
        .orderBy('date')
      const selectedLessonIds = input.lessonIds ?? availableLessons.map((lesson) => lesson.id)
      const selectedLessonIdSet = new Set(selectedLessonIds)
      const lessons = availableLessons.filter((lesson) => selectedLessonIdSet.has(lesson.id))

      if (lessons.length !== selectedLessonIds.length) {
        throw new EnrollmentException(
          'Choose lessons from the selected class after the start date.'
        )
      }

      for (const enrollment of enrollments) {
        enrollment.useTransaction(trx)
        enrollment.merge({
          swimmingClassId: swimmingClass.id,
          termId: swimmingClass.termId,
          startDate: input.startDate,
        })
        await enrollment.save()
        await enrollment.related('lessons').sync(selectedLessonIds)
      }

      return enrollments.length
    })
  }

  async withdrawFromClass(school: School, input: WithdrawLearnerInput): Promise<void> {
    await db.transaction(async (trx) => {
      const enrollment = await Enrollment.query({ client: trx })
        .where('id', input.enrollmentId)
        .where('schoolId', school.id)
        .where('status', EnrollmentStatus.ACTIVE)
        .forUpdate()
        .first()

      if (!enrollment) {
        throw new EnrollmentException('This learner is no longer enrolled in an active term.')
      }

      enrollment.useTransaction(trx)
      enrollment.merge({ swimmingClassId: null, startDate: null })
      await enrollment.save()
      await enrollment.related('lessons').sync([])
    })
  }

  /**
   * Offboards a learner who is leaving the school. Their live enrolments are cancelled, so
   * they drop off class lists, the Dashboard and Finance, and they come off every lesson from
   * today on. Past lessons, attendance, reflections and their details stay. An unpaid invoice
   * loses their lines, and is cancelled once nobody is left on it.
   */
  async offboard(schoolId: number, learnerId: number, reason: string | null): Promise<Learner> {
    return db.transaction(async (trx) => {
      const learner = await Learner.query({ client: trx })
        .where('id', learnerId)
        .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', schoolId))
        .forUpdate()
        .first()
      if (!learner) {
        throw new EnrollmentException('This learner is not part of your school.')
      }
      if (learner.offboardedAt) {
        throw new EnrollmentException('This learner has already been offboarded.')
      }

      const enrollments = await Enrollment.query({ client: trx })
        .where('learnerId', learner.id)
        .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
      const enrollmentIds = enrollments.map((enrollment) => enrollment.id)

      if (enrollmentIds.length > 0) {
        const today = DateTime.now().toISODate()!
        await trx
          .from('enrollment_lessons')
          .whereIn('enrollment_id', enrollmentIds)
          .whereIn('class_lesson_id', (lessons) =>
            lessons.from('class_lessons').select('id').where('date', '>=', today)
          )
          .delete()
        await Enrollment.query({ client: trx }).whereIn('id', enrollmentIds).update({
          status: EnrollmentStatus.CANCELLED,
          swimmingClassId: null,
          reservedUntil: null,
        })

        const purchases = await Purchase.query({ client: trx })
          .whereNotIn('status', [PurchaseStatus.PAID, PurchaseStatus.CANCELLED])
          .whereHas('items', (items) => items.whereIn('enrollmentId', enrollmentIds))
          .preload('items', (items) => items.preload('enrollment'))
        for (const purchase of purchases) {
          const live = purchase.items.filter(
            (item) => item.enrollment.status !== EnrollmentStatus.CANCELLED
          )
          purchase.useTransaction(trx)
          purchase.merge({
            totalAmount: live.reduce((total, item) => total + item.amount, 0),
            ...(live.length === 0 ? { status: PurchaseStatus.CANCELLED } : {}),
          })
          await purchase.save()
        }
      }

      learner.useTransaction(trx)
      learner.merge({ offboardedAt: DateTime.now(), offboardReason: reason })
      await learner.save()

      // Once nobody on the sign-up is staying, the family's sign-up is closed.
      const staying = await Learner.query({ client: trx })
        .where('signupId', learner.signupId)
        .whereNull('offboardedAt')
        .first()
      if (!staying) {
        await Signup.query({ client: trx })
          .where('id', learner.signupId)
          .update({ closedAt: DateTime.now().toSQL({ includeOffset: false }) })
      }
      return learner
    })
  }
}

/** "A", "A and B", "A, B and C". */
function listNames(names: string[]): string {
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
