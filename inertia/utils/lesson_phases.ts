/** One of the organisation's lesson phases, as `LessonPhaseService` sends it. */
export type LessonPhaseOption = {
  id: number
  name: string
  position: number
  numbered: boolean
  isActive: boolean
}

/** A section of a lesson plan: one phase, or the activities planned before phases existed. */
export type PhaseSection = {
  key: string
  id: number | null
  name: string
  numbered: boolean
}

/**
 * The organisation's phases in lesson order, then any phase a lesson still uses that has since
 * been turned off (named from the lesson's copy of it), then activities with no phase.
 */
export function phaseSections(
  phases: LessonPhaseOption[],
  activities: { lessonPhaseId: number | null; phase: string | null }[]
): PhaseSection[] {
  const sections: PhaseSection[] = phases.map((phase) => ({
    key: `phase-${phase.id}`,
    id: phase.id,
    name: phase.name,
    numbered: phase.numbered,
  }))
  for (const activity of activities) {
    if (activity.lessonPhaseId !== null && !sections.some((s) => s.id === activity.lessonPhaseId)) {
      sections.push({
        key: `phase-${activity.lessonPhaseId}`,
        id: activity.lessonPhaseId,
        name: activity.phase ?? 'Phase',
        numbered: false,
      })
    }
  }
  if (activities.some((activity) => activity.lessonPhaseId === null)) {
    sections.push({
      key: 'unphased',
      id: null,
      name: 'Other activities',
      numbered: false,
    })
  }
  return sections
}
