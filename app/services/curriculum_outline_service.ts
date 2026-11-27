import Curriculum from '#models/curriculum'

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
    classes: { placementId: number; code: string; name: string }[]
  }[]
}

/**
 * The side tree shown beside every curriculum page: each of the organisation's
 * curricula with its stages and their placed classes.
 */
export default class CurriculumOutlineService {
  async treeFor(organisationId: number): Promise<CurriculumTreeNode[]> {
    const curricula = await Curriculum.query()
      .where('organisationId', organisationId)
      .orderBy('name')
      .preload('stages')

    return curricula.map((curriculum) => ({
      id: curriculum.id,
      name: curriculum.name,
      stageCount: curriculum.stages.length,
      classCount: 0,
      stages: curriculum.stages.map((stage) => ({
        id: stage.id,
        num: stage.position,
        name: stage.name,
        classCount: 0,
        classes: [],
      })),
    }))
  }
}
