import Curriculum from '#models/curriculum'

export type CurriculumOption = {
  id: number
  name: string
  stageCount: number
  stages: { position: number; name: string }[]
}

/**
 * The curricula a Level can be linked to: the organisation's published ones,
 * plus any `alsoIds` (curricula already linked, even if since unpublished) so
 * an existing link still shows in its picker.
 */
export async function curriculumOptions(
  organisationId: number,
  alsoIds: number[] = []
): Promise<CurriculumOption[]> {
  const curricula = await Curriculum.query()
    .where('organisationId', organisationId)
    .where((query) => {
      query.where('status', 'published')
      if (alsoIds.length > 0) {
        query.orWhereIn('id', alsoIds)
      }
    })
    .preload('stages', (stages) => stages.orderBy('position'))
    .orderBy('name')
  return curricula.map((curriculum) => ({
    id: curriculum.id,
    name: curriculum.name,
    stageCount: curriculum.stages.length,
    stages: curriculum.stages.map((stage) => ({ position: stage.position, name: stage.name })),
  }))
}
