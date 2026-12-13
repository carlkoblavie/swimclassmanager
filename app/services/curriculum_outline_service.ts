import Curriculum from '#models/curriculum'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SwimmingClass from '#models/swimming_class'
import type Level from '#models/level'
import LevelStage from '#models/level_stage'
import { byName } from '#services/natural_sort'
import {
  curriculumClassContent,
  type CurriculumClassContent,
} from '#services/curriculum_class_content'

export type CurriculumTreeNode = {
  id: number
  name: string
  stageCount: number
  classCount: number
  stages: {
    id: number
    num: number
    name: string
    classCount: number
    classes: { placementId: number; code: string; name: string; skillCount: number }[]
  }[]
}

export type CurriculumOutline = {
  stages: {
    id: number
    num: number
    name: string
    placements: { id: number; code: string; classId: number; name: string }[]
  }[]
}

/** One curriculum class as a Level stage row lists it, with its content (shown collapsed). */
export type LevelClassRow = CurriculumClassContent & {
  curriculumClassId: number
  position: number
}

export type ClassUsage = {
  curriculumId: number
  curriculumName: string
  placementId: number
  code: string
}

/**
 * The single source for placement codes ("2.1" is stage position, then place in
 * the stage), their order, the ladder, previous/next, and where a class is used.
 */
export default class CurriculumOutlineService {
  /** `placement.stage` must be preloaded. */
  codeFor(placement: CurriculumStageClass): string {
    return `${placement.stage.position}.${placement.position}`
  }

  /** The code the next class added to this stage would get. */
  async nextCodeFor(stage: CurriculumStage): Promise<string> {
    const count = await CurriculumStageClass.query()
      .where('curriculumStageId', stage.id)
      .count('* as total')
      .first()
      .then((row) => Number(row?.$extras.total ?? 0))
    return `${stage.position}.${count + 1}`
  }

  /** Stages in order, each with its placed classes in order. */
  async outline(curriculumId: number): Promise<CurriculumOutline> {
    const curriculum = await Curriculum.query()
      .where('id', curriculumId)
      .preload('stages', (stages) =>
        stages.preload('placements', (placements) =>
          placements.preload('stage').preload('curriculumClass')
        )
      )
      .firstOrFail()

    return {
      stages: curriculum.stages.map((stage) => ({
        id: stage.id,
        num: stage.position,
        name: stage.name,
        placements: stage.placements.map((placement) => ({
          id: placement.id,
          code: this.codeFor(placement),
          classId: placement.curriculumClassId,
          name: placement.curriculumClass.name,
        })),
      })),
    }
  }

  /** Every curriculum of the organisation that places this class, with its code there. */
  async usedIn(classId: number, organisationId: number): Promise<ClassUsage[]> {
    const placements = await CurriculumStageClass.query()
      .where('curriculumClassId', classId)
      .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
      .preload('stage')
      .preload('curriculum')

    return placements
      .map((placement) => ({
        curriculumId: placement.curriculumId,
        curriculumName: placement.curriculum.name,
        placementId: placement.id,
        code: this.codeFor(placement),
      }))
      .sort((a, b) => byName(a.curriculumName, b.curriculumName))
  }

  /** `usedIn` for every class of the organisation at once, keyed by class id. */
  async usageByClass(organisationId: number): Promise<Map<number, ClassUsage[]>> {
    const placements = await CurriculumStageClass.query()
      .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
      .preload('stage')
      .preload('curriculum')

    const usage = new Map<number, ClassUsage[]>()
    for (const placement of placements) {
      const entries = usage.get(placement.curriculumClassId) ?? []
      entries.push({
        curriculumId: placement.curriculumId,
        curriculumName: placement.curriculum.name,
        placementId: placement.id,
        code: this.codeFor(placement),
      })
      usage.set(placement.curriculumClassId, entries)
    }
    for (const entries of usage.values()) {
      entries.sort((a, b) => byName(a.curriculumName, b.curriculumName))
    }
    return usage
  }

  /**
   * Why a class can't leave a curriculum (or be deleted) while scheduled classes run it, or null.
   * Names each Level and school, distinct. A cancelled instance blocks deletion (it still
   * references the class) but not removal from a stage. With no curriculum, any Level counts.
   */
  async scheduledUseRefusal(
    curriculumId: number | null,
    curriculumClassId: number,
    action: 'removed from this stage' | 'deleted'
  ): Promise<string | null> {
    const instances = await SwimmingClass.query()
      .where('curriculumClassId', curriculumClassId)
      .if(curriculumId !== null, (query) =>
        query.whereHas('level', (levels) => levels.where('curriculumId', curriculumId!))
      )
      .if(action === 'removed from this stage', (query) => query.whereNull('cancelledAt'))
      .preload('level')
      .preload('school')
    if (instances.length === 0) {
      return null
    }
    const uses = [
      ...new Set(instances.map((item) => `${item.level.name} at ${item.school.name}`)),
    ].sort(byName)
    return `Scheduled in ${uses.join(', ')} \u2014 it can't be ${action}.`
  }

  /**
   * Why a library class can't be deleted, or null when it can: it must be unplaced and nobody's
   * prerequisite.
   */
  async deletionBlock(classId: number): Promise<string | null> {
    const scheduled = await this.scheduledUseRefusal(null, classId, 'deleted')
    if (scheduled) {
      return scheduled
    }

    const placements = await CurriculumStageClass.query()
      .where('curriculumClassId', classId)
      .distinct('curriculum_id')
    if (placements.length > 0) {
      const count = placements.length
      return `Used in ${count} ${count === 1 ? 'curriculum' : 'curricula'} \u2014 remove it from every stage first`
    }

    const dependants = await CurriculumClassPrerequisite.query()
      .where('prerequisiteClassId', classId)
      .preload('curriculumClass')
    if (dependants.length > 0) {
      const names = [...new Set(dependants.map((link) => link.curriculumClass.name))].sort()
      return `Required by ${names.join(', ')} \u2014 remove it as a prerequisite first`
    }
    return null
  }

  /** Distinct skills and total goals over the classes placed in a curriculum. */
  async totalsFor(curriculumId: number): Promise<{ skills: number; goals: number }> {
    const placements = await CurriculumStageClass.query()
      .where('curriculumId', curriculumId)
      .preload('curriculumClass', (query) => query.withCount('goals').preload('skills'))

    const skillIds = new Set<number>()
    let goals = 0
    for (const placement of placements) {
      goals += Number(placement.curriculumClass.$extras.goals_count ?? 0)
      for (const skill of placement.curriculumClass.skills) {
        skillIds.add(skill.id)
      }
    }
    return { skills: skillIds.size, goals }
  }

  /** The first `count` stages of a curriculum with their classes and skill counts, as a Level shows them. */
  async firstStages(curriculumId: number, count: number) {
    const stages = await CurriculumStage.query()
      .where('curriculumId', curriculumId)
      .where('position', '<=', count)
      .orderBy('position')
      .preload('placements', (placements) =>
        placements
          .preload('stage')
          .preload('curriculumClass', (query) => query.withCount('skills'))
          .orderBy('position')
      )

    return stages.map((stage) => ({
      num: stage.position,
      name: stage.name,
      classes: stage.placements.map((placement) => ({
        code: this.codeFor(placement),
        name: placement.curriculumClass.name,
        skillCount: Number(placement.curriculumClass.$extras.skills_count ?? 0),
      })),
    }))
  }

  /** Curriculum stages with their placed classes and content, loaded once per curriculum. */
  protected stagesByCurriculum = new Map<number, Promise<CurriculumStage[]>>()

  protected curriculumStages(curriculumId: number): Promise<CurriculumStage[]> {
    let stages = this.stagesByCurriculum.get(curriculumId)
    if (!stages) {
      stages = CurriculumStage.query()
        .where('curriculumId', curriculumId)
        .orderBy('position')
        .preload('placements', (placements) =>
          placements
            .preload('curriculumClass', (query) =>
              query.withScopes((scopes) => scopes.withContent())
            )
            .orderBy('position')
        )
        .exec()
      this.stagesByCurriculum.set(curriculumId, stages)
    }
    return stages
  }

  /**
   * A Level's curriculum classes in curriculum order, keyed by the Level stage at the same
   * position as the curriculum stage that holds them. Empty when the Level has no curriculum.
   * Uses the Level's preloaded `stages` when present; curricula shared by several Levels are
   * loaded once.
   */
  async levelClasses(level: Level): Promise<Map<number, LevelClassRow[]>> {
    const byStage = new Map<number, LevelClassRow[]>()
    if (level.curriculumId === null) {
      return byStage
    }

    const levelStages =
      (level.$preloaded as { stages?: LevelStage[] }).stages ??
      (await LevelStage.query().where('levelId', level.id))
    const stageIdByPosition = new Map(levelStages.map((stage) => [stage.position, stage.id]))

    const curriculumStages = await this.curriculumStages(level.curriculumId)
    const stages = curriculumStages.filter(
      (stage) => level.stageCount === null || stage.position <= level.stageCount
    )
    for (const stage of stages) {
      const levelStageId = stageIdByPosition.get(stage.position)
      if (levelStageId === undefined) {
        continue
      }
      byStage.set(
        levelStageId,
        stage.placements.map((placement) => ({
          ...curriculumClassContent(placement.curriculumClass),
          curriculumClassId: placement.curriculumClassId,
          position: placement.position,
        }))
      )
    }
    return byStage
  }

  /** The side tree shown beside every curriculum page. */
  async treeFor(organisationId: number): Promise<CurriculumTreeNode[]> {
    const curricula = await Curriculum.query()
      .where('organisationId', organisationId)
      .preload('stages', (stages) =>
        stages.preload('placements', (placements) =>
          placements
            .preload('stage')
            .preload('curriculumClass', (query) => query.withCount('skills'))
        )
      )

    curricula.sort((a, b) => a.position - b.position || a.id - b.id)

    return curricula.map((curriculum) => {
      const stages = curriculum.stages.map((stage) => {
        const classes = stage.placements.map((placement) => ({
          placementId: placement.id,
          code: this.codeFor(placement),
          name: placement.curriculumClass.name,
          skillCount: Number(placement.curriculumClass.$extras.skills_count ?? 0),
        }))
        return {
          id: stage.id,
          num: stage.position,
          name: stage.name,
          classCount: classes.length,
          classes,
        }
      })

      return {
        id: curriculum.id,
        name: curriculum.name,
        stageCount: stages.length,
        classCount: stages.reduce((sum, stage) => sum + stage.classCount, 0),
        stages,
      }
    })
  }
}
