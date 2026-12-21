import Level from '#models/level'

export type PlanLevelOption = { value: string; label: string }

/**
 * The cohort Levels a plan can give access to: every Level in the
 * organisation, labelled "Program · Level", sorted by that label.
 */
export async function planLevelOptions(organisationId: number): Promise<PlanLevelOption[]> {
  const levels = await Level.query()
    .withScopes((scopes) => scopes.forOrganisation(organisationId))
    .preload('program')

  return levels
    .map((level) => ({ value: String(level.id), label: `${level.program.name} · ${level.name}` }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
