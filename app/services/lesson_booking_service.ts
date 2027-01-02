import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import PlanAllowanceException from '#exceptions/plan_allowance_exception'
import ClassLesson from '#models/class_lesson'
import Enrollment from '#models/enrollment'
import type School from '#models/school'
import type SwimmingClass from '#models/swimming_class'
import PlanUsageService from '#services/plan_usage_service'
import { EnrollmentStatus } from '#values/enrollment_status'

/** A class's weekly slot in one cycle: its lessons on that weekday at that time. */
export type SlotSelection = { termId: number; weekday: number; startTime: string | null }

/**
 * Schedules children onto lessons (`enrollment_lessons`). Every write goes through
 * `PlanUsageService.assertCanSchedule`, so a child is never scheduled past their plan.
 */
export default class LessonBookingService {
  protected usage = new PlanUsageService()

  /**
   * Schedule the child onto lessons of their Level's classes. All or nothing: refused as a
   * whole, creating nothing, when their plans don't cover every new lesson.
   * Returns how many lessons were newly scheduled.
   */
  async book(school: School, enrollmentId: number, lessonIds: number[]): Promise<number> {
    return db.transaction(async (trx) => {
      const enrollment = await this.loadEnrollment(school, enrollmentId, trx)
      const lessons = await ClassLesson.query({ client: trx })
        .whereIn('id', [...new Set(lessonIds)])
        .whereHas('swimmingClass', (classQuery) =>
          classQuery.where('schoolId', school.id).where('levelId', enrollment.levelId)
        )
      if (lessons.length === 0 || lessons.length !== new Set(lessonIds).size) {
        throw new PlanAllowanceException("Choose lessons from this child's level.")
      }

      await this.usage.assertCanSchedule(
        enrollment.id,
        lessons.map((lesson) => lesson.id),
        trx
      )

      const bookedRows = await trx
        .from('enrollment_lessons')
        .where('enrollment_id', enrollment.id)
        .select('class_lesson_id')
      const booked = new Set(bookedRows.map((row) => Number(row.class_lesson_id)))
      const now = DateTime.now().toSQL({ includeOffset: false })
      const rows = lessons
        .filter((lesson) => !booked.has(lesson.id))
        .map((lesson) => ({
          enrollment_id: enrollment.id,
          class_lesson_id: lesson.id,
          created_at: now,
          updated_at: now,
        }))
      if (rows.length > 0) {
        await trx.table('enrollment_lessons').multiInsert(rows)
      }
      return rows.length
    })
  }

  /**
   * Schedule the child onto every upcoming lesson (today on) of the class's slot: its lessons in
   * the cycle on that weekday at that start time. Refused as a whole past the plan.
   */
  async bookSlot(
    school: School,
    enrollmentId: number,
    swimmingClass: SwimmingClass,
    slot: SlotSelection
  ): Promise<number> {
    const lessons = await this.slotLessons(swimmingClass, slot)
    if (lessons.length === 0) {
      throw new PlanAllowanceException('That slot has no upcoming lessons in this cycle.')
    }
    return this.book(
      school,
      enrollmentId,
      lessons.map((lesson) => lesson.id)
    )
  }

  /** The class's upcoming lessons (today on) in one cycle, weekday and start time. */
  async slotLessons(swimmingClass: SwimmingClass, slot: SlotSelection): Promise<ClassLesson[]> {
    const lessons = await ClassLesson.query()
      .where('swimmingClassId', swimmingClass.id)
      .where('termId', slot.termId)
      .where('date', '>=', DateTime.now().toISODate()!)
      .orderBy('date')
    return lessons.filter(
      (lesson) =>
        lesson.date.weekday === slot.weekday &&
        (lesson.startTime ?? swimmingClass.startTime) === slot.startTime
    )
  }

  /** Take the child off a lesson that has no attendance mark for them yet. */
  async unbook(school: School, enrollmentId: number, lessonId: number): Promise<void> {
    await db.transaction(async (trx) => {
      const enrollment = await this.loadEnrollment(school, enrollmentId, trx)
      const marked = await trx
        .from('lesson_attendances')
        .where('class_lesson_id', lessonId)
        .where('learner_id', enrollment.learnerId)
        .first()
      if (marked) {
        throw new PlanAllowanceException(
          'Attendance is already marked for this lesson, so it stays on the plan.'
        )
      }
      await trx
        .from('enrollment_lessons')
        .where('enrollment_id', enrollment.id)
        .where('class_lesson_id', lessonId)
        .delete()
    })
  }

  protected async loadEnrollment(
    school: School,
    enrollmentId: number,
    trx: TransactionClientContract
  ): Promise<Enrollment> {
    const enrollment = await Enrollment.query({ client: trx })
      .where('id', enrollmentId)
      .where('schoolId', school.id)
      .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
      .whereNull('pausedAt')
      .first()
    if (!enrollment) {
      throw new PlanAllowanceException('Choose a child enrolled at this school.')
    }
    return enrollment
  }
}
