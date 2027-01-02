import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { DateTime } from 'luxon'
import ClassAuthoringException from '#exceptions/class_authoring_exception'
import ClassLesson from '#models/class_lesson'
import Level from '#models/level'
import type SwimmingClass from '#models/swimming_class'
import Term from '#models/term'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'

/**
 * A recurring slot: the weekdays and start time a class runs at in one cycle. Lessons are what
 * get scheduled; a slot only generates them in bulk. The window defaults to the whole cycle.
 */
export type LessonSlot = {
  termId: number
  weekdays: number[]
  startTime: string
  startDate?: DateTime
  endDate?: DateTime
  location?: string | null
  /** Make-up lessons for children who bought mid-cycle: outside the class and Level caps. */
  isMakeup?: boolean
}

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

export function assertDateWithinTerm(date: DateTime, term: Term): void {
  if (date < term.startsOn.startOf('day') || date > term.endsOn.startOf('day')) {
    throw new ClassAuthoringException(
      `Lesson dates must fall within ${term.name} (${term.startsOn.toFormat('d LLL yyyy')} – ${term.endsOn.toFormat('d LLL yyyy')}).`
    )
  }
}

export default class LessonSlotService {
  protected capacity = new ClassLessonCapacityService()

  /**
   * One lesson per slot weekday in the window, each storing the slot's cycle, time and place.
   * Dates the class already has a lesson on are skipped. Refused as a whole, creating nothing,
   * past the class's or the Level's lessons per cycle; make-ups are outside those caps (each
   * child's plan still caps them when they're booked).
   */
  async generate(
    swimmingClass: SwimmingClass,
    slot: LessonSlot,
    outerTrx?: TransactionClientContract
  ): Promise<ClassLesson[]> {
    const generate = async (trx: TransactionClientContract) => {
      const term = await Term.query({ client: trx })
        .where('id', slot.termId)
        .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', swimmingClass.schoolId))
        .first()
      if (!term) {
        throw new ClassAuthoringException('Choose a term from one of this school’s swim years.')
      }
      const startDate = slot.startDate ?? term.startsOn
      const endDate = slot.endDate ?? term.endsOn

      const existing = await ClassLesson.query({ client: trx })
        .where('swimmingClassId', swimmingClass.id)
        .select('date')
      const existingDates = new Set(existing.map((lesson) => lesson.date.toISODate()))
      const dates = this.datesInWindow(startDate, endDate, slot.weekdays).filter(
        (date) => !existingDates.has(date.toISODate())
      )
      for (const date of dates) {
        assertDateWithinTerm(date, term)
      }

      // The class's lesson cap is per cycle.
      const classCountRow = await ClassLesson.query({ client: trx })
        .where('swimmingClassId', swimmingClass.id)
        .where('termId', term.id)
        .where('isMakeup', false)
        .count('* as total')
        .first()
      const classCount = Number(classCountRow?.$extras.total ?? 0)
      if (!slot.isMakeup && classCount + dates.length > swimmingClass.maxLessons) {
        const remaining = Math.max(swimmingClass.maxLessons - classCount, 0)
        throw new ClassAuthoringException(
          `This class can only have ${plural(swimmingClass.maxLessons, 'lesson')} in ${term.name}. You're trying to add ${dates.length} more, but only ${plural(remaining, 'slot')} remaining.`
        )
      }

      // The Level's lesson cap is shared by its classes within a cycle.
      const level = await Level.findOrFail(swimmingClass.levelId, { client: trx })
      if (!slot.isMakeup && level.classesCount !== null) {
        const levelCount = await this.capacity.countForLevel(
          swimmingClass.schoolId,
          swimmingClass.levelId,
          term.id,
          trx
        )
        if (levelCount + dates.length > level.classesCount) {
          throw new ClassAuthoringException(
            `This level can only have ${plural(level.classesCount, 'lesson')} a term.`
          )
        }
      }

      // The class remembers its latest slot and place as defaults for planning.
      const location = slot.location || swimmingClass.location
      swimmingClass.useTransaction(trx)
      swimmingClass.weekday = slot.weekdays[0]
      swimmingClass.startTime = slot.startTime
      swimmingClass.location = location
      await swimmingClass.save()

      // New lessons start with the class's goals as their objectives, so they can be
      // planned and printed straight away.
      const goals: { text: string }[] = swimmingClass.curriculumClassId
        ? await trx
            .from('curriculum_class_goals')
            .where('curriculum_class_id', swimmingClass.curriculumClassId)
            .orderBy('position')
            .select('text')
        : []
      const objectives = goals.map((goal) => goal.text).join('\n') || null

      const lessons: ClassLesson[] = []
      for (const date of dates) {
        lessons.push(
          await swimmingClass.related('lessons').create({
            date,
            termId: term.id,
            startTime: slot.startTime,
            location,
            isMakeup: slot.isMakeup ?? false,
            objectives,
            notes: null,
            observation: null,
            concludedAt: null,
          })
        )
      }
      return lessons
    }

    return outerTrx ? generate(outerTrx) : db.transaction(generate)
  }

  protected datesInWindow(startDate: DateTime, endDate: DateTime, weekdays: number[]): DateTime[] {
    const allowed = new Set(weekdays)
    const end = endDate.startOf('day')
    const dates: DateTime[] = []
    for (let cursor = startDate.startOf('day'); cursor <= end; cursor = cursor.plus({ days: 1 })) {
      if (allowed.has(cursor.weekday)) {
        dates.push(cursor)
      }
    }
    return dates
  }
}
