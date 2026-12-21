import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import ClassAuthoringException from '#exceptions/class_authoring_exception'

type ClassRow = {
  id: number
  school_id: number
  level_id: number
  level_stage_id: number
  curriculum_class_id: number
  code: string
  name: string
  term_id: number | null
  weekday: number | null
  start_time: string | null
  location: string | null
  max_lessons: number
}

export type ConsolidationGroup = {
  keptClassId: number
  keptCode: string
  name: string
  foldedClassIds: number[]
  lessonsMoved: number
  enrolmentsMoved: number
}

export type ConsolidationSummary = {
  groups: ConsolidationGroup[]
  /** Classes whose cycle was cleared: a class no longer belongs to one cycle. */
  releasedFromTerm: number
}

/**
 * Folds the scheduled classes that run the same curriculum class on the same Level stage of a
 * school (one per cycle, until Phase 3) into one class: the oldest live one. The others' lessons
 * (which keep their own cycle, time and place), placed children and legacy class skills move
 * onto it and they are deleted. Every class is then released from its cycle.
 *
 * One transaction; refuses, changing nothing, when two classes of a group have a lesson on the
 * same date (a class holds one lesson per date).
 */
export default class ClassConsolidationService {
  async consolidate(
    options: { schoolId?: number; dryRun?: boolean } = {}
  ): Promise<ConsolidationSummary> {
    const trx = await db.transaction()
    try {
      const summary = await this.run(trx, options.schoolId)
      if (options.dryRun) {
        await trx.rollback()
      } else {
        await trx.commit()
      }
      return summary
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  protected async run(
    trx: TransactionClientContract,
    schoolId: number | undefined
  ): Promise<ConsolidationSummary> {
    const classes = (await trx
      .from('swimming_classes')
      .whereNull('cancelled_at')
      .if(schoolId !== undefined, (query) => query.where('school_id', schoolId!))
      .orderBy('id')) as ClassRow[]

    const groups = new Map<string, ClassRow[]>()
    for (const row of classes) {
      const key = `${row.school_id}:${row.level_stage_id}:${row.curriculum_class_id}`
      groups.set(key, [...(groups.get(key) ?? []), row])
    }

    const problems: string[] = []
    const summary: ConsolidationSummary = { groups: [], releasedFromTerm: 0 }
    for (const [keeper, ...duplicates] of groups.values()) {
      if (duplicates.length === 0) {
        continue
      }
      const group: ConsolidationGroup = {
        keptClassId: keeper.id,
        keptCode: keeper.code,
        name: keeper.name,
        foldedClassIds: [],
        lessonsMoved: 0,
        enrolmentsMoved: 0,
      }
      for (const duplicate of duplicates) {
        const clash = await this.dateClashes(trx, duplicate.id, keeper.id)
        if (clash.length > 0) {
          problems.push(
            `Class ${duplicate.code} (${duplicate.id}) and ${keeper.code} (${keeper.id}) both have a lesson on ${clash.join(', ')}.`
          )
          continue
        }
        await this.fold(trx, duplicate, keeper, group)
      }
      summary.groups.push(group)
    }

    if (problems.length > 0) {
      throw new ClassAuthoringException(
        `Nothing was consolidated:\n${problems.map((problem) => `- ${problem}`).join('\n')}`
      )
    }

    summary.releasedFromTerm = Number(
      await trx
        .from('swimming_classes')
        .whereNotNull('term_id')
        .if(schoolId !== undefined, (query) => query.where('school_id', schoolId!))
        .update({ term_id: null })
    )
    return summary
  }

  protected async dateClashes(
    trx: TransactionClientContract,
    duplicateId: number,
    keeperId: number
  ): Promise<string[]> {
    const rows = await trx
      .from('class_lessons as mine')
      .join('class_lessons as theirs', 'theirs.date', 'mine.date')
      .where('mine.swimming_class_id', duplicateId)
      .where('theirs.swimming_class_id', keeperId)
      .select('mine.date as date')
    return rows.map((row) => String(row.date).slice(0, 10))
  }

  protected async fold(
    trx: TransactionClientContract,
    duplicate: ClassRow,
    keeper: ClassRow,
    group: ConsolidationGroup
  ) {
    // Lessons keep their own cycle; one still without it takes its old class's cycle.
    await trx
      .from('class_lessons')
      .where('swimming_class_id', duplicate.id)
      .whereNull('term_id')
      .update({ term_id: duplicate.term_id })
    group.lessonsMoved += Number(
      await trx
        .from('class_lessons')
        .where('swimming_class_id', duplicate.id)
        .update({ swimming_class_id: keeper.id })
    )
    group.enrolmentsMoved += Number(
      await trx
        .from('enrollments')
        .where('swimming_class_id', duplicate.id)
        .update({ swimming_class_id: keeper.id })
    )

    // Legacy class skills: move those the keeper lacks; the rest go with the duplicate.
    const keptSkills = await trx
      .from('class_skills')
      .where('swimming_class_id', keeper.id)
      .select('skill_bank_skill_id')
    await trx
      .from('class_skills')
      .where('swimming_class_id', duplicate.id)
      .whereNotIn(
        'skill_bank_skill_id',
        keptSkills.map((row) => row.skill_bank_skill_id)
      )
      .update({ swimming_class_id: keeper.id })

    // The keeper takes the duplicate's last slot and place when it has none of its own, and
    // the larger per-cycle lesson cap.
    await trx
      .from('swimming_classes')
      .where('id', keeper.id)
      .update({
        weekday: keeper.weekday ?? duplicate.weekday,
        start_time: keeper.start_time ?? duplicate.start_time,
        location: keeper.location ?? duplicate.location,
        max_lessons: Math.max(keeper.max_lessons, duplicate.max_lessons),
      })
    keeper.weekday = keeper.weekday ?? duplicate.weekday
    keeper.start_time = keeper.start_time ?? duplicate.start_time
    keeper.location = keeper.location ?? duplicate.location
    keeper.max_lessons = Math.max(keeper.max_lessons, duplicate.max_lessons)

    await trx.from('swimming_classes').where('id', duplicate.id).delete()
    group.foldedClassIds.push(duplicate.id)
  }
}
