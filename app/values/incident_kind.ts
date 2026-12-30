/** What kind of incident a report records. */
export const IncidentKind = {
  INJURY: 'injury',
  NEAR_MISS: 'near_miss',
  BEHAVIOUR: 'behaviour',
  SAFETY: 'safety',
  OTHER: 'other',
} as const

export type IncidentKind = (typeof IncidentKind)[keyof typeof IncidentKind]

export const INCIDENT_KIND_LABELS: Record<IncidentKind, string> = {
  injury: 'Injury',
  near_miss: 'Near miss',
  behaviour: 'Behaviour',
  safety: 'Safety issue',
  other: 'Other',
}
