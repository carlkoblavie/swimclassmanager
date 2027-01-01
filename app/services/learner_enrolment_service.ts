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
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { placeLearnersValidator, withdrawLearnerValidator } from '#validators/enrolment'

type PlaceLearnersInput = Infer<typeof placeLearnersValidator>
type WithdrawLearnerInput = Infer<typeof withdrawLearnerValidator>

/** What offboarding changed, saved on the learner so undoing it puts exactly that back. */
type OffboardUndo = {
  enrollments: { id: number; status: string; swimmingClassId: number | null }[]
  bookings: { enrollmentId: number; classLessonId: number }[]
}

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
      await this.offboardLearner(learner, reason, trx)
      return learner
    })
  }

  /**
   * Withdraws a family's sign-up: every learner on it who hasn't left yet is offboarded with
   * the same reason, and the sign-up closes. Each can be brought back with Undo offboarding.
   */
  async withdrawSignup(schoolId: number, signupId: number, reason: string | null): Promise<number> {
    return db.transaction(async (trx) => {
      const signup = await Signup.query({ client: trx })
        .where('id', signupId)
        .where('schoolId', schoolId)
        .first()
      if (!signup) {
        throw new EnrollmentException('This sign-up is not part of your school.')
      }
      const learners = await Learner.query({ client: trx })
        .where('signupId', signup.id)
        .whereNull('offboardedAt')
        .orderBy('id')
        .forUpdate()
      for (const learner of learners) {
        await this.offboardLearner(learner, reason, trx)
      }
      if (!signup.closedAt) {
        signup.useTransaction(trx)
        signup.closedAt = DateTime.now()
        await signup.save()
      }
      return learners.length
    })
  }

  private async offboardLearner(
    learner: Learner,
    reason: string | null,
    trx: TransactionClientContract
  ): Promise<void> {
    const enrollments = await Enrollment.query({ client: trx })
      .where('learnerId', learner.id)
      .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
    const enrollmentIds = enrollments.map((enrollment) => enrollment.id)
    const undo: OffboardUndo = {
      enrollments: enrollments.map((enrollment) => ({
        id: enrollment.id,
        status: enrollment.status,
        swimmingClassId: enrollment.swimmingClassId,
      })),
      bookings: [],
    }

    if (enrollmentIds.length > 0) {
      const today = DateTime.now().toISODate()!
      const upcoming = trx
        .from('enrollment_lessons')
        .whereIn('enrollment_id', enrollmentIds)
        .whereIn('class_lesson_id', (lessons) =>
          lessons.from('class_lessons').select('id').where('date', '>=', today)
        )
      const removed: { enrollment_id: number; class_lesson_id: number }[] = await upcoming
        .clone()
        .select('enrollment_id', 'class_lesson_id')
      undo.bookings = removed.map((row) => ({
        enrollmentId: Number(row.enrollment_id),
        classLessonId: Number(row.class_lesson_id),
      }))
      await upcoming.delete()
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

    // Once nobody else on the sign-up is staying, the family's sign-up is closed.
    const staying = await Learner.query({ client: trx })
      .where('signupId', learner.signupId)
      .whereNot('id', learner.id)
      .whereNull('offboardedAt')
      .first()
    if (!staying) {
      await Signup.query({ client: trx })
        .where('id', learner.signupId)
        .whereNull('closedAt')
        .update({ closedAt: DateTime.now().toSQL({ includeOffset: false }) })
    }

    learner.useTransaction(trx)
    learner.merge({
      offboardedAt: DateTime.now(),
      offboardReason: reason,
      offboardUndo: JSON.stringify(undo),
    })
    await learner.save()
  }

  /**
   * Undoes offboarding: the learner's enrolments come back as they were, with the lessons
   * offboarding took them off, their lines go back on the family's invoice, and the sign-up
   * reopens. Nothing that happened since is changed.
   */
  async undoOffboarding(schoolId: number, learnerId: number): Promise<Learner> {
    return db.transaction(async (trx) => {
      const learner = await Learner.query({ client: trx })
        .where('id', learnerId)
        .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', schoolId))
        .forUpdate()
        .first()
      if (!learner) {
        throw new EnrollmentException('This learner is not part of your school.')
      }
      if (!learner.offboardedAt) {
        throw new EnrollmentException('This learner is not offboarded.')
      }
      const undo: OffboardUndo = learner.offboardUndo
        ? JSON.parse(learner.offboardUndo)
        : { enrollments: [], bookings: [] }

      // Only enrolments still cancelled come back; anything changed since is left alone.
      const cancelled = await Enrollment.query({ client: trx })
        .whereIn(
          'id',
          undo.enrollments.map((saved) => saved.id)
        )
        .where('status', EnrollmentStatus.CANCELLED)
      const restoredIds = cancelled.map((enrollment) => enrollment.id)
      for (const enrollment of cancelled) {
        const saved = undo.enrollments.find((row) => row.id === enrollment.id)!
        enrollment.useTransaction(trx)
        enrollment.merge({
          status: saved.status as EnrollmentStatus,
          swimmingClassId: saved.swimmingClassId,
        })
        await enrollment.save()
      }

      const bookings = undo.bookings.filter((booking) => restoredIds.includes(booking.enrollmentId))
      if (bookings.length > 0) {
        const stillThere = await trx
          .from('class_lessons')
          .whereIn(
            'id',
            bookings.map((booking) => booking.classLessonId)
          )
          .select('id')
        const lessonIds = new Set(stillThere.map((row) => Number(row.id)))
        const booked = await trx
          .from('enrollment_lessons')
          .whereIn('enrollment_id', restoredIds)
          .select('enrollment_id', 'class_lesson_id')
        const bookedKeys = new Set(
          booked.map((row) => `${row.enrollment_id}:${row.class_lesson_id}`)
        )
        const now = DateTime.now().toSQL({ includeOffset: false })
        const rows = bookings
          .filter(
            (booking) =>
              lessonIds.has(booking.classLessonId) &&
              !bookedKeys.has(`${booking.enrollmentId}:${booking.classLessonId}`)
          )
          .map((booking) => ({
            enrollment_id: booking.enrollmentId,
            class_lesson_id: booking.classLessonId,
            created_at: now,
            updated_at: now,
          }))
        if (rows.length > 0) {
          await trx.table('enrollment_lessons').multiInsert(rows)
        }
      }

      // Their invoice lines count again. An invoice paid or cancelled since is open again
      // when they still owe on it.
      if (restoredIds.length > 0) {
        const purchases = await Purchase.query({ client: trx })
          .whereHas('items', (items) => items.whereIn('enrollmentId', restoredIds))
          .preload('items', (items) =>
            items.preload('enrollment', (enrollments) => enrollments.preload('termPayments'))
          )
        for (const purchase of purchases) {
          const live = purchase.items.filter(
            (item) => item.enrollment.status !== EnrollmentStatus.CANCELLED
          )
          const owes = live.some(
            (item) =>
              restoredIds.includes(item.enrollmentId) &&
              item.enrollment.termPayments.some((payment) => payment.amountPaid < payment.amount)
          )
          purchase.useTransaction(trx)
          purchase.merge({
            totalAmount: live.reduce((total, item) => total + item.amount, 0),
            ...(owes && purchase.status !== PurchaseStatus.PENDING
              ? { status: PurchaseStatus.PENDING, paidAt: null }
              : {}),
          })
          await purchase.save()
        }
      }

      // The learner is staying again, so their family's sign-up is open.
      await Signup.query({ client: trx }).where('id', learner.signupId).update({ closedAt: null })

      learner.useTransaction(trx)
      learner.merge({ offboardedAt: null, offboardReason: null, offboardUndo: null })
      await learner.save()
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
