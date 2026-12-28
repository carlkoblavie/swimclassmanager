import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import LessonPhase from '#models/lesson_phase'

/** The SAG Standard lesson plan: every organisation starts with these phases. */
const DEFAULT_PHASES = [
  { name: 'Starter', numbered: false },
  { name: 'Introduction', numbered: false },
  { name: 'Main', numbered: true },
  { name: 'Plenary', numbered: false },
]

/** What a page needs to show a phase. */
export type LessonPhaseOption = {
  id: number
  name: string
  position: number
  numbered: boolean
  isActive: boolean
}

export function lessonPhaseOption(phase: LessonPhase): LessonPhaseOption {
  return {
    id: phase.id,
    name: phase.name,
    position: phase.position,
    // SQLite returns booleans as 0/1.
    numbered: Boolean(phase.numbered),
    isActive: Boolean(phase.isActive),
  }
}

export default class LessonPhaseService {
  /**
   * The organisation's phases in lesson order, active ones only unless asked. An organisation
   * that has never had phases gets the default ones the first time they're needed.
   */
  async forOrganisation(
    organisationId: number,
    options: { includeInactive?: boolean; client?: TransactionClientContract } = {}
  ): Promise<LessonPhase[]> {
    const query = options.client ? { client: options.client } : {}
    let phases = await LessonPhase.query(query)
      .where('organisationId', organisationId)
      .orderBy('position')
      .orderBy('id')
    if (phases.length === 0) {
      phases = await LessonPhase.createMany(
        DEFAULT_PHASES.map((phase, index) => ({
          ...phase,
          organisationId,
          position: index + 1,
          isActive: true,
        })),
        query
      )
    }
    return options.includeInactive ? phases : phases.filter((phase) => phase.isActive)
  }
}
