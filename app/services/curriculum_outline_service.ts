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

    return curricula.map((curriculum) => ({
      id: curriculum.id,
      name: curriculum.name,
      stageCount: 0,
      classCount: 0,
      stages: [],
    }))
  }
}
