import { Link } from '@inertiajs/react'
import { UnstyledButton } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import { stageAccent } from '~/components/curriculum/stage_accent'
import {
  classes,
  IconTile,
  PathIcon,
  paths,
  plural,
  stageIcon,
  ui,
} from '~/components/curriculum/curriculum_ui'

type Stage = CurriculumTreeNode['stages'][number]

const RAIL = 40

function EndRow({
  marker,
  label,
  labelColor,
  text,
}: {
  marker: React.ReactNode
  label: string
  labelColor: string
  text: string
}) {
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
      <div
        style={{
          flex: 'none',
          width: RAIL,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        {marker}
      </div>
      <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', color: labelColor }}>
        {label}
      </span>
      <span style={{ fontSize: 12.5, color: ui.faint }}>{text}</span>
    </div>
  )
}

function StageStep({
  stage,
  previous,
  next,
  warned,
}: {
  stage: Stage
  previous: Stage | null
  next: Stage | null
  warned: Set<number>
}) {
  const accent = stageAccent(stage.num)
  const before = stageAccent(previous?.num ?? stage.num)
  const after = next ? stageAccent(next.num) : null

  return (
    <div style={{ display: 'flex', gap: 16 }}>
      <div
        aria-hidden="true"
        style={{
          flex: 'none',
          width: RAIL,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <span
          style={{
            width: 3,
            height: 16,
            borderRadius: 2,
            background: `linear-gradient(${before.color}55, ${accent.color}88)`,
          }}
        />
        <span
          style={{
            width: 40,
            height: 40,
            flex: 'none',
            borderRadius: '50%',
            background: accent.text,
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 15,
            fontWeight: 800,
            boxShadow: `0 0 0 5px ${accent.tint}`,
          }}
        >
          {stage.num}
        </span>
        <span
          style={{
            flex: 1,
            width: 3,
            minHeight: 16,
            borderRadius: 2,
            background: after
              ? `linear-gradient(${accent.color}88, ${after.color}55)`
              : `${accent.color}44`,
          }}
        />
      </div>
      <div style={{ flex: 1, minWidth: 0, paddingTop: 16 }}>
        <div
          style={{
            background: '#fff',
            border: `1px solid ${ui.border}`,
            borderTop: `3px solid ${accent.color}`,
            borderRadius: 15,
            overflow: 'hidden',
          }}
        >
          <UnstyledButton
            component={Link}
            href={urlFor('curriculum_stages.show', { id: stage.id })}
            className={classes.row}
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              padding: '13px 16px',
              width: '100%',
              color: 'inherit',
            }}
          >
            <IconTile size={32} radius={9} bg={ui.tile} fg="#5c6b82">
              <PathIcon d={stageIcon(stage.num)} size={15} />
            </IconTile>
            <div style={{ flex: '1 1 140px', minWidth: 0 }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.14em',
                  color: accent.text,
                }}
              >
                {`STAGE ${stage.num}`}
              </div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 800,
                  letterSpacing: '-0.015em',
                  marginTop: 1,
                  color: ui.ink,
                }}
              >
                {stage.name}
              </div>
            </div>
            <span
              style={{
                flex: 'none',
                marginLeft: 'auto',
                fontSize: 12,
                color: ui.faint,
                whiteSpace: 'nowrap',
              }}
            >
              {`${plural(stage.classCount, 'class', 'classes')} · ${plural(stage.lessonCount, 'lesson', 'lessons')}`}
            </span>
            <PathIcon d={paths.chevronRight} size={15} strokeWidth={2.4} color="#9aa8bd" />
          </UnstyledButton>
          {stage.classes.length === 0 ? (
            <div
              style={{
                borderTop: '1px solid #f2f5f9',
                padding: '11px 16px 12px 60px',
                fontSize: 12.5,
                color: ui.faint,
              }}
            >
              No classes yet
            </div>
          ) : (
            <ol
              style={{
                listStyle: 'none',
                margin: 0,
                borderTop: '1px solid #f2f5f9',
                padding: '8px 16px 12px clamp(8px, 6vw, 48px)',
              }}
            >
              {stage.classes.map((entry, index) => (
                <li key={entry.placementId} style={{ display: 'flex', gap: 12 }}>
                  <div
                    aria-hidden="true"
                    style={{
                      flex: 'none',
                      width: 10,
                      marginLeft: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        width: 2,
                        height: 11,
                        background: index === 0 ? 'transparent' : `${accent.color}55`,
                      }}
                    />
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        flex: 'none',
                        borderRadius: '50%',
                        background: '#fff',
                        border: `2px solid ${accent.color}`,
                        boxSizing: 'border-box',
                      }}
                    />
                    <span
                      style={{
                        flex: 1,
                        width: 2,
                        background:
                          index === stage.classes.length - 1 ? 'transparent' : `${accent.color}55`,
                      }}
                    />
                  </div>
                  <UnstyledButton
                    component={Link}
                    href={urlFor('curriculum_placements.show', { id: entry.placementId })}
                    className={classes.row}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 10,
                      padding: '4px 6px',
                      borderRadius: 7,
                      color: 'inherit',
                    }}
                  >
                    <span
                      style={{
                        flex: 'none',
                        fontSize: 11,
                        fontWeight: 800,
                        color: accent.text,
                        width: 26,
                      }}
                    >
                      {entry.code}
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 13,
                        color: ui.body,
                        lineHeight: 1.4,
                        textWrap: 'pretty',
                      }}
                    >
                      {entry.name}
                    </span>
                    {warned.has(entry.placementId) && (
                      <IconAlertTriangle
                        size={14}
                        aria-label="Needs attention"
                        color="#b45309"
                        style={{ flex: 'none', alignSelf: 'center' }}
                      />
                    )}
                    <span
                      style={{
                        flex: 'none',
                        fontSize: 11.5,
                        color: ui.faint,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {plural(entry.lessonCount, 'lesson', 'lessons')}
                    </span>
                  </UnstyledButton>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * The curriculum's progression: an entry ring, each stage as a numbered step
 * with its classes, an "Add stage" step, then the completion ring.
 */
export default function ProgressionLadder({
  stages,
  warned,
  onAddStage,
}: {
  stages: Stage[]
  warned: Set<number>
  onAddStage: () => void
}) {
  const first = stageAccent(1)
  const last = stages.length > 0 ? stageAccent(stages[stages.length - 1].num) : null
  const nextNum = stages.length + 1

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <EndRow
        marker={
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              background: '#fff',
              border: `3px solid ${first.color}`,
              boxSizing: 'border-box',
            }}
          />
        }
        label="ENTRY"
        labelColor={ui.muted}
        text="New learners start at stage 1"
      />

      {stages.map((stage, index) => (
        <StageStep
          key={stage.id}
          stage={stage}
          previous={stages[index - 1] ?? null}
          next={stages[index + 1] ?? null}
          warned={warned}
        />
      ))}

      <div style={{ display: 'flex', gap: 16 }}>
        <div
          aria-hidden="true"
          style={{
            flex: 'none',
            width: RAIL,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              width: 3,
              height: 16,
              borderRadius: 2,
              background: last ? `${last.color}44` : '#dde6f0',
            }}
          />
          <span
            style={{
              width: 40,
              height: 40,
              flex: 'none',
              borderRadius: '50%',
              border: '2px dashed #b9cde3',
              color: ui.link,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxSizing: 'border-box',
              background: '#fff',
            }}
          >
            <PathIcon d={paths.plus} size={15} strokeWidth={2.6} />
          </span>
          <span style={{ flex: 1, width: 0, borderLeft: '2px dashed #d3e1f0', minHeight: 16 }} />
        </div>
        <UnstyledButton
          onClick={onAddStage}
          className={classes.dashed}
          style={{
            flex: 1,
            minWidth: 0,
            marginTop: 16,
            border: '1.5px dashed #d9e2ec',
            borderRadius: 14,
            padding: '11px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            color: ui.link,
            alignSelf: 'flex-start',
          }}
        >
          <span style={{ fontSize: 13.5, fontWeight: 700 }}>{`Add stage ${nextNum}`}</span>
          <span style={{ fontSize: 12.5, color: ui.faint }}>
            {stages.length > 0
              ? `Reached after finishing stage ${stages.length}`
              : 'Where learners start this curriculum'}
          </span>
        </UnstyledButton>
      </div>

      <EndRow
        marker={
          <span
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: '#e7f6ef',
              color: '#15803d',
              border: '2px solid #22a061',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxSizing: 'border-box',
            }}
          >
            <PathIcon d={paths.flag} size={14} strokeWidth={2.4} />
          </span>
        }
        label="COMPLETE"
        labelColor="#15803d"
        text="Learners who clear the final class finish this curriculum"
      />
    </div>
  )
}
