import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import { byName } from '#services/natural_sort'

export type CurriculumWarning = {
  placementId: number
  code: string
  className: string
  prerequisiteName: string | null
  reason: 'placed_later' | 'missing' | 'no_skills'
}

/** Prerequisite rules: no cycles on save, and warnings that keep a curriculum a draft. */
@inject()
export default class CurriculumPrerequisiteService {
  constructor(protected outline: CurriculumOutlineService) {}

  /** True when making `prerequisiteId` a prerequisite of `classId` would close a loop. */
  async wouldCreateCycle(classId: number, prerequisiteId: number): Promise<boolean> {
    if (classId === prerequisiteId) {
      return true
    }

    // A loop appears when `prerequisiteId` already depends, directly or not, on `classId`.
    const seen = new Set<number>([prerequisiteId])
    let frontier = [prerequisiteId]
    while (frontier.length > 0) {
      const rows = await db
        .from('curriculum_class_prerequisites')
        .whereIn('curriculum_class_id', frontier)
        .select('prerequisite_class_id')
      frontier = []
      for (const row of rows) {
        const next = Number(row.prerequisite_class_id)
        if (next === classId) {
          return true
        }
        if (!seen.has(next)) {
          seen.add(next)
          frontier.push(next)
        }
      }
    }
    return false
  }

  /** Placements that break a prerequisite rule or have no skills, in curriculum order. */
  async warningsFor(curriculumId: number): Promise<CurriculumWarning[]> {
    const { stages } = await this.outline.outline(curriculumId)
    const placements = stages.flatMap((stage) => stage.placements)
    if (placements.length === 0) {
      return []
    }

    const classIds = placements.map((placement) => placement.classId)
    const orderOf = new Map(placements.map((placement, index) => [placement.classId, index]))

    const links = await db
      .from('curriculum_class_prerequisites')
      .join(
        'curriculum_classes',
        'curriculum_classes.id',
        'curriculum_class_prerequisites.prerequisite_class_id'
      )
      .whereIn('curriculum_class_prerequisites.curriculum_class_id', classIds)
      .select(
        'curriculum_class_prerequisites.curriculum_class_id as classId',
        'curriculum_classes.id as prerequisiteId',
        'curriculum_classes.name as prerequisiteName'
      )
    links.sort((a, b) => byName(a.prerequisiteName, b.prerequisiteName))
    const withSkills = new Set(
      (
        await db
          .from('curriculum_class_skills')
          .whereIn('curriculum_class_id', classIds)
          .distinct('curriculum_class_id')
      ).map((row) => Number(row.curriculum_class_id))
    )

    const warnings: CurriculumWarning[] = []
    placements.forEach((placement, index) => {
      const base = { placementId: placement.id, code: placement.code, className: placement.name }
      if (!withSkills.has(placement.classId)) {
        warnings.push({ ...base, prerequisiteName: null, reason: 'no_skills' })
      }
      for (const link of links.filter((entry) => Number(entry.classId) === placement.classId)) {
        const at = orderOf.get(Number(link.prerequisiteId))
        if (at === undefined) {
          warnings.push({ ...base, prerequisiteName: link.prerequisiteName, reason: 'missing' })
        } else if (at > index) {
          warnings.push({
            ...base,
            prerequisiteName: link.prerequisiteName,
            reason: 'placed_later',
          })
        }
      }
    })
    return warnings
  }
}
