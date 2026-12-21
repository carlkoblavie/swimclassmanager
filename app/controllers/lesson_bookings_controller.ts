import type { HttpContext } from '@adonisjs/core/http'
import Enrollment from '#models/enrollment'
import School from '#models/school'
import SwimmingClass from '#models/swimming_class'
import LessonBookingService from '#services/lesson_booking_service'
import { lessonCount } from '#services/plan_usage_service'
import { bookLessonValidator, bookSlotValidator } from '#validators/swimming_class'

/**
 * Schedules children onto lessons: one lesson, or every upcoming lesson of a class's weekly slot
 * in a cycle. Refused past the child's plan (PlanAllowanceException flashes why).
 */
export default class LessonBookingsController {
  async store({ auth, request, response, params, session }: HttpContext) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const { enrollmentId } = await request.validateUsing(bookLessonValidator)

    const booked = await new LessonBookingService().book(school, enrollmentId, [Number(params.id)])
    session.flash(
      'success',
      booked > 0
        ? `${await this.childName(enrollmentId)} scheduled on this lesson.`
        : `${await this.childName(enrollmentId)} is already on this lesson.`
    )
    return response.redirect().back()
  }

  async storeSlot({ auth, request, response, params, session }: HttpContext) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const payload = await request.validateUsing(bookSlotValidator)
    const swimmingClass = await SwimmingClass.query()
      .where('id', params.id)
      .where('schoolId', school.id)
      .firstOrFail()

    const booked = await new LessonBookingService().bookSlot(
      school,
      payload.enrollmentId,
      swimmingClass,
      payload
    )
    session.flash(
      'success',
      `${await this.childName(payload.enrollmentId)} scheduled on ${lessonCount(booked)}.`
    )
    return response.redirect().back()
  }

  async destroy({ auth, response, params, session }: HttpContext) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const enrollmentId = Number(params.enrollmentId)

    await new LessonBookingService().unbook(school, enrollmentId, Number(params.id))
    session.flash('success', `${await this.childName(enrollmentId)} taken off this lesson.`)
    return response.redirect().back()
  }

  protected async childName(enrollmentId: number): Promise<string> {
    const enrollment = await Enrollment.query()
      .where('id', enrollmentId)
      .preload('learner')
      .firstOrFail()
    return `${enrollment.learner.firstName} ${enrollment.learner.lastName}`
  }
}
