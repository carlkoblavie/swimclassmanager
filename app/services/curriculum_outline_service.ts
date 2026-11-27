import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'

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
    /** Lessons over every class placed in this stage. */
    lessonCount: number
    classes: { placementId: number; code: string; name: string; lessonCount: number }[]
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
      .sort((a, b) => a.curriculumName.localeCompare(b.curriculumName))
  }

  /** Lessons and teaching time over the classes placed in a curriculum (lessons x class duration). */
  async totalsFor(curriculumId: number): Promise<{ lessons: number; totalMinutes: number }> {
    const placements = await CurriculumStageClass.query()
      .where('curriculumId', curriculumId)
      .preload('curriculumClass', (query) => query.withCount('lessons'))

    let lessons = 0
    let totalMinutes = 0
    for (const placement of placements) {
      const count = Number(placement.curriculumClass.$extras.lessons_count ?? 0)
      lessons += count
      totalMinutes += count * placement.curriculumClass.durationMinutes
    }
    return { lessons, totalMinutes }
  }

  /** The side tree shown beside every curriculum page. */
  async treeFor(organisationId: number): Promise<CurriculumTreeNode[]> {
    const curricula = await Curriculum.query()
      .where('organisationId', organisationId)
      .orderBy('name')
      .preload('stages', (stages) =>
        stages.preload('placements', (placements) =>
          placements
            .preload('stage')
            .preload('curriculumClass', (query) => query.withCount('lessons'))
        )
      )

    return curricula.map((curriculum) => {
      const stages = curriculum.stages.map((stage) => {
        const classes = stage.placements.map((placement) => ({
          placementId: placement.id,
          code: this.codeFor(placement),
          name: placement.curriculumClass.name,
          lessonCount: Number(placement.curriculumClass.$extras.lessons_count ?? 0),
        }))
        return {
          id: stage.id,
          num: stage.position,
          name: stage.name,
          classCount: classes.length,
          lessonCount: classes.reduce((sum, entry) => sum + entry.lessonCount, 0),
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
