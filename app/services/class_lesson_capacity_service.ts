import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import ClassLesson from '#models/class_lesson'

/** The key `countByLevelAndTerm` files a Level's lesson count under for one term. */
export function levelTermKey(levelId: number, termId: number | null): string {
  return `${levelId}:${termId ?? 'none'}`
}

/**
 * A Level's lesson cap (`levels.classes_count`) applies per term: these count
 * the lessons of a Level's classes that run in one term (each lesson's own cycle). Make-up
 * lessons are outside the cap.
 */
export default class ClassLessonCapacityService {
  /** Lessons per Level in one term (`null` = lessons with no term). */
  async countByLevel(
    schoolId: number,
    levelIds: number[],
    termId: number | null,
    client?: TransactionClientContract
  ): Promise<Map<number, number>> {
    const counts = new Map<number, number>()
    const byLevelAndTerm = await this.countByLevelAndTerm(schoolId, levelIds, client)
    for (const levelId of new Set(levelIds)) {
      counts.set(levelId, byLevelAndTerm.get(levelTermKey(levelId, termId)) ?? 0)
    }
    return counts
  }

  /** Lessons per Level and term, keyed by `levelTermKey`. */
  async countByLevelAndTerm(
    schoolId: number,
    levelIds: number[],
    client?: TransactionClientContract
  ): Promise<Map<string, number>> {
    const uniqueLevelIds = [...new Set(levelIds)]
    const counts = new Map<string, number>()

    if (uniqueLevelIds.length === 0) {
      return counts
    }

    const query = client ? ClassLesson.query({ client }) : ClassLesson.query()
    const rows = await query
      .join('swimming_classes', 'swimming_classes.id', 'class_lessons.swimming_class_id')
      .where('swimming_classes.school_id', schoolId)
      .whereIn('swimming_classes.level_id', uniqueLevelIds)
      .where('class_lessons.is_makeup', false)
      .select('swimming_classes.level_id as levelId', 'class_lessons.term_id as termId')
      .count('class_lessons.id as total')
      .groupBy('swimming_classes.level_id', 'class_lessons.term_id')

    for (const row of rows) {
      const termId = row.$extras.termId === null ? null : Number(row.$extras.termId)
      counts.set(levelTermKey(Number(row.$extras.levelId), termId), Number(row.$extras.total ?? 0))
    }

    return counts
  }

  /** Lessons of the Level's classes in one term. */
  async countForLevel(
    schoolId: number,
    levelId: number,
    termId: number | null,
    client?: TransactionClientContract
  ): Promise<number> {
    const counts = await this.countByLevel(schoolId, [levelId], termId, client)
    return counts.get(levelId) ?? 0
  }
}
