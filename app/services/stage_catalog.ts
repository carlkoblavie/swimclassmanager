import Program from '#models/program'
import type School from '#models/school'

/**
 * The school's curriculum as Program → Level → Stage, for the Assign stages picker on the
 * Enrolment page and the learner profile. Levels the school has switched off are left out.
 */
export async function stageCatalog(school: Pick<School, 'id' | 'organisationId'>) {
  const programs = await Program.query()
    .withScopes((scopes) => scopes.forOrganisation(school.organisationId))
    .withScopes((scopes) => scopes.active())
    .preload('levels', (levelQuery) =>
      levelQuery
        .preload('schoolLevelSettings', (settingsQuery) =>
          settingsQuery.where('schoolId', school.id)
        )
        .preload('stages', (stagesQuery) => stagesQuery.orderBy('position'))
        .orderBy('id')
    )
    .orderBy('name')

  return programs.map((program) => ({
    id: program.id,
    name: program.name,
    levels: program.levels
      .filter((level) => (level.schoolLevelSettings?.[0]?.available ?? true) !== false)
      .map((level) => ({
        id: level.id,
        name: level.name,
        stages: (level.stages ?? []).map((stage) => ({
          id: stage.id,
          name: stage.name,
          position: stage.position,
        })),
      })),
  }))
}
