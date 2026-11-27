import type { ReactNode } from 'react'
import { IconTile, PathIcon, SmallLabel, ui } from '~/components/curriculum/curriculum_ui'

export type Fact = {
  label: string
  value: ReactNode
  /** A grey line under the value. */
  note?: string
  /** An icon path shown in a small tile beside the fact. */
  icon?: string
  testId?: string
}

/**
 * The grey strip of figures along the bottom of a header card: the curriculum's
 * stages, classes, lessons and time, or a class's duration, lessons and skills.
 */
export default function FactStrip({ facts, minWidth = 140 }: { facts: Fact[]; minWidth?: number }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}px, 1fr))`,
        borderTop: `1px solid ${ui.divider}`,
        background: ui.strip,
      }}
    >
      {facts.map((fact) => (
        <div
          key={fact.label}
          data-testid={fact.testId}
          style={{
            padding: fact.icon ? '13px 22px' : '14px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 11,
            minWidth: 0,
          }}
        >
          {fact.icon && (
            <IconTile size={32} radius={9} bg="#edf1f6" fg="#5c6b82">
              <PathIcon d={fact.icon} size={15} />
            </IconTile>
          )}
          <div style={{ minWidth: 0 }}>
            <SmallLabel size={9.5} style={{ letterSpacing: '0.13em', whiteSpace: 'nowrap' }}>
              {fact.label}
            </SmallLabel>
            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                marginTop: fact.icon ? 1 : 5,
                whiteSpace: 'nowrap',
              }}
            >
              {fact.value}
            </div>
            {fact.note && (
              <div
                style={{
                  fontSize: 11.5,
                  color: ui.faint,
                  marginTop: 2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {fact.note}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
