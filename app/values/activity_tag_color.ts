export const ACTIVITY_TAG_COLORS = [
  'blue',
  'grape',
  'teal',
  'orange',
  'pink',
  'cyan',
  'lime',
  'violet',
  'red',
  'indigo',
] as const

export type ActivityTagColor = (typeof ACTIVITY_TAG_COLORS)[number]

export const DEFAULT_ACTIVITY_TAG_COLOR: ActivityTagColor = 'blue'
