import type { CSSProperties, ReactNode } from 'react'
import classes from '~/components/curriculum/curriculum.module.css'

export { classes }

/**
 * Colours of the curriculum views. Greys are a step darker than the design so
 * small text keeps at least 4.5:1 contrast on white and on the subtle strips.
 */
export const ui = {
  ink: '#0b1220',
  body: '#3f4d63',
  label: '#4a586e',
  muted: '#5c6b82',
  faint: '#627087',
  link: '#0b6fd0',
  border: '#e8edf4',
  divider: '#eef2f7',
  strip: '#f8fafc',
  tile: '#f3f6fa',
  danger: '#991b1b',
  shadow: '0 1px 2px rgba(16,32,56,0.04)',
}

/**
 * The one style every stage shares; stages are told apart by number, not
 * colour. `color` fills shapes (bars, rings, borders), `text` is for numbers
 * and labels (also white text on a filled circle), `tint` the pale background.
 */
export const stageTone = { color: ui.faint, text: ui.faint, tint: ui.tile }

/** SVG paths from the design for the curriculum, stage and stat icons. */
export const paths = {
  waves:
    'M2 6c2 0 2-1.5 4-1.5S8 6 10 6s2-1.5 4-1.5S16 6 18 6s2-1.5 4-1.5M2 12c2 0 2-1.5 4-1.5S8 12 10 12s2-1.5 4-1.5S16 12 18 12s2-1.5 4-1.5M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5S16 18 18 18s2-1.5 4-1.5',
  curricula: [
    'M2 16c2 0 2-1.5 4-1.5S8 16 10 16s2-1.5 4-1.5S16 16 18 16s2-1.5 4-1.5M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 9v3',
    'M3 17c3 0 3-2 6-2s3 2 6 2 3-2 6-2M4 11l5-3 4 2 5-4',
    'M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5S16 18 18 18s2-1.5 4-1.5M8 13l3-6 3 3 3-4',
    'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  ],
  stages: [
    'M12 22s-7-4.5-7-11a7 7 0 0 1 14 0c0 6.5-7 11-7 11zM12 8v5M9.5 10.5h5',
    'M3 20h18M6 20V10l6-6 6 6v10M10 20v-5h4v5',
    'M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z',
    'M4 21V4M4 4h11l-2 4 2 4H4',
  ],
  stat: {
    stages: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
    classes:
      'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.5M18 14.3c1.8.8 3 2.6 3 4.7',
    skills: 'M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z',
    goals: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  },
  flag: 'M4 21V4M4 4h11l-2 4 2 4H4',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronUp: 'M6 15l6-6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  goals: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  star: 'M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z',
  clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2',
  target:
    'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM12 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
}

export function curriculumIcon(index: number) {
  return paths.curricula[index % paths.curricula.length]
}

export function stageIcon(num: number) {
  return paths.stages[(Math.max(num, 1) - 1) % paths.stages.length]
}

export function PathIcon({
  d,
  size = 14,
  strokeWidth = 2,
  color = 'currentColor',
  style,
}: {
  d: string
  size?: number
  strokeWidth?: number
  color?: string
  style?: CSSProperties
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ flex: 'none', ...style }}
    >
      <path d={d} />
    </svg>
  )
}

/** A rounded square holding an icon or a code. */
export function IconTile({
  size,
  radius,
  bg,
  fg,
  children,
  fontSize,
  hidden,
}: {
  size: number
  radius: number
  bg: string
  fg: string
  children: ReactNode
  fontSize?: number
  /** Hide from assistive tech when the same text is read elsewhere. */
  hidden?: boolean
}) {
  return (
    <span
      aria-hidden={hidden ? 'true' : undefined}
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: radius,
        background: bg,
        color: fg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize,
        fontWeight: 800,
      }}
    >
      {children}
    </span>
  )
}

/** The white, softly shadowed card every curriculum view is built from. */
export function Panel({
  children,
  style,
  testId,
}: {
  children: ReactNode
  style?: CSSProperties
  testId?: string
}) {
  return (
    <div
      data-testid={testId}
      style={{
        background: '#fff',
        border: `1px solid ${ui.border}`,
        borderRadius: 16,
        boxShadow: ui.shadow,
        overflow: 'hidden',
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/** Small, uppercase, letter-spaced label. */
export function SmallLabel({
  children,
  color = ui.faint,
  size = 10.5,
  style,
}: {
  children: ReactNode
  color?: string
  size?: number
  style?: CSSProperties
}) {
  return (
    <span
      style={{
        fontSize: size,
        fontWeight: 800,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        color,
        ...style,
      }}
    >
      {children}
    </span>
  )
}

/** Text-only action in the design's quiet style. */
export const textAction: CSSProperties = {
  fontSize: 12.5,
  fontWeight: 700,
  color: ui.muted,
  padding: '7px 10px',
  borderRadius: 8,
  background: 'transparent',
  border: 0,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** Blue "+ Add …" action. */
export const addAction: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 12.5,
  fontWeight: 700,
  color: ui.link,
  padding: '5px 8px',
  borderRadius: 7,
  background: 'transparent',
  border: 0,
  cursor: 'pointer',
}

/** Small icon-only button (move, edit, remove). Always give it an aria-label. */
export const iconButton: CSSProperties = {
  flex: 'none',
  display: 'flex',
  padding: 6,
  borderRadius: 7,
  border: 0,
  background: 'transparent',
  color: '#8592a6',
  cursor: 'pointer',
}

/**
 * Dashed inline input ("To be able to…", "+ Add skill"). Pair it with
 * `classes.quietInput`, which draws the focus ring.
 */
export const quietInput: CSSProperties = {
  font: 'inherit',
  flex: 1,
  minWidth: 0,
  border: '1px dashed #cdd8e6',
  borderRadius: 8,
  padding: '6px 10px',
  fontSize: 13,
  background: '#fff',
  color: '#0b1220',
  outline: 'none',
}

export const truncate: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
}

export function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}
