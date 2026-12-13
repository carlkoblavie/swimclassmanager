import { useState, type ReactNode } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { Box, Collapse, UnstyledButton, VisuallyHidden } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { urlFor } from '~/client'
import NewCurriculumModal from '~/components/curriculum/new_curriculum_modal'
import ShellCrumbs, { type Breadcrumb } from '~/components/curriculum/shell_crumbs'
import ShellHeader from '~/components/curriculum/shell_header'
import { stageAccent } from '~/components/curriculum/stage_accent'
import {
  classes,
  curriculumIcon,
  IconTile,
  PathIcon,
  paths,
  SmallLabel,
  truncate,
  ui,
} from '~/components/curriculum/curriculum_ui'

export type CurriculumTreeNode = {
  id: number
  name: string
  stageCount: number
  classCount: number
  stages: {
    id: number
    num: number
    name: string
    classCount: number
    classes: { placementId: number; code: string; name: string; skillCount: number }[]
  }[]
}

export type CurriculumShellProps = {
  tree: CurriculumTreeNode[]
  selected: { curriculumId?: number; stageId?: number; placementId?: number; library?: boolean }
  breadcrumbs: Breadcrumb[]
  children: ReactNode
}

const rowBase = {
  display: 'flex',
  alignItems: 'center',
  width: '100%',
  textDecoration: 'none',
  color: 'inherit',
} as const

function TreePanel({
  tree,
  selected,
  onNew,
}: Pick<CurriculumShellProps, 'tree' | 'selected'> & { onNew: () => void }) {
  return (
    <nav
      aria-label="Curricula"
      style={{
        background: '#fff',
        border: `1px solid ${ui.border}`,
        borderRadius: 16,
        boxShadow: ui.shadow,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '13px 16px',
          borderBottom: `1px solid ${ui.divider}`,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <SmallLabel>Curricula</SmallLabel>
        <UnstyledButton
          onClick={onNew}
          className={classes.row}
          style={{
            marginLeft: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12.5,
            fontWeight: 700,
            color: ui.link,
            padding: '4px 8px',
            borderRadius: 7,
          }}
        >
          <PathIcon d={paths.plus} size={12} strokeWidth={2.6} />
          New
        </UnstyledButton>
        <UnstyledButton
          component={Link}
          href={urlFor('curriculum_imports.create')}
          aria-label="Import from a Program"
          title="Import from a Program"
          className={classes.row}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12.5,
            fontWeight: 700,
            color: ui.link,
            padding: '4px 8px',
            borderRadius: 7,
          }}
        >
          <PathIcon d={paths.import} size={12} strokeWidth={2.6} />
          Import
        </UnstyledButton>
      </div>
      <div style={{ padding: '8px 8px 0' }}>
        <UnstyledButton
          component={Link}
          href={urlFor('curriculum_classes.index')}
          className={classes.row}
          aria-current={selected.library ? 'page' : undefined}
          style={{
            ...rowBase,
            gap: 10,
            padding: '8px 10px',
            borderRadius: 9,
            fontSize: 13.5,
            fontWeight: selected.library ? 800 : 600,
            color: selected.library ? ui.ink : ui.link,
            background: selected.library ? ui.tile : 'transparent',
          }}
        >
          <IconTile size={24} radius={7} bg="transparent" fg={ui.faint}>
            <PathIcon d={paths.goals} size={13} />
          </IconTile>
          Class library
        </UnstyledButton>
      </div>
      <div style={{ padding: 8 }}>
        {tree.map((node, index) => {
          const active = node.id === selected.curriculumId
          const onCurriculum = active && !selected.stageId
          return (
            <div key={node.id}>
              <UnstyledButton
                component={Link}
                href={urlFor('curricula.show', { id: node.id })}
                className={classes.row}
                aria-current={onCurriculum ? 'page' : undefined}
                style={{
                  ...rowBase,
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 9,
                  background: onCurriculum ? ui.tile : 'transparent',
                }}
              >
                <IconTile
                  size={24}
                  radius={7}
                  bg={active ? '#eef3f9' : 'transparent'}
                  fg={active ? '#3d6ea5' : ui.faint}
                >
                  <PathIcon d={curriculumIcon(index)} size={13} />
                </IconTile>
                <span
                  style={{
                    ...truncate,
                    flex: 1,
                    fontSize: 13.5,
                    fontWeight: active ? 800 : 500,
                    color: active ? ui.ink : ui.label,
                  }}
                >
                  {node.name}
                </span>
              </UnstyledButton>
              {active && node.stages.length > 0 && (
                <div
                  style={{
                    margin: '2px 0 8px 22px',
                    paddingLeft: 10,
                    borderLeft: '1px solid #e6eef8',
                  }}
                >
                  {node.stages.map((stage) => {
                    const accent = stageAccent(stage.num)
                    const stageOn = stage.id === selected.stageId
                    return (
                      <div key={stage.id}>
                        <UnstyledButton
                          component={Link}
                          href={urlFor('curriculum_stages.show', { id: stage.id })}
                          className={classes.row}
                          aria-current={stageOn && !selected.placementId ? 'page' : undefined}
                          style={{
                            ...rowBase,
                            gap: 8,
                            padding: '6px 9px',
                            borderRadius: 8,
                            background: stageOn && !selected.placementId ? ui.tile : 'transparent',
                          }}
                        >
                          <IconTile
                            size={18}
                            radius={9}
                            bg={accent.tint}
                            fg={accent.text}
                            fontSize={10}
                            hidden
                          >
                            {stage.num}
                          </IconTile>
                          <span
                            style={{
                              ...truncate,
                              flex: 1,
                              fontSize: 12.5,
                              fontWeight: stageOn ? 800 : 600,
                              color: stageOn ? ui.ink : ui.label,
                            }}
                          >
                            <VisuallyHidden>{`${stage.num}. `}</VisuallyHidden>
                            {stage.name}
                          </span>
                          <span style={{ flex: 'none', fontSize: 11, color: ui.faint }}>
                            {stage.classCount}
                            <VisuallyHidden>
                              {` ${stage.classCount === 1 ? 'class' : 'classes'}`}
                            </VisuallyHidden>
                          </span>
                        </UnstyledButton>
                        {stageOn &&
                          stage.classes.map((entry) => {
                            const classOn = entry.placementId === selected.placementId
                            return (
                              <UnstyledButton
                                key={entry.placementId}
                                component={Link}
                                href={urlFor('curriculum_placements.show', {
                                  id: entry.placementId,
                                })}
                                title={`${entry.code} ${entry.name}`}
                                className={classes.row}
                                aria-current={classOn ? 'page' : undefined}
                                style={{
                                  ...rowBase,
                                  alignItems: 'flex-start',
                                  gap: 8,
                                  padding: '5px 9px 5px 20px',
                                  borderRadius: 8,
                                  background: classOn ? ui.tile : 'transparent',
                                }}
                              >
                                <span
                                  aria-hidden="true"
                                  style={{
                                    flex: 'none',
                                    width: 3,
                                    height: 14,
                                    borderRadius: 2,
                                    marginTop: 2,
                                    background: classOn ? accent.color : 'transparent',
                                  }}
                                />
                                <span
                                  style={{
                                    ...truncate,
                                    flex: 1,
                                    fontSize: 12,
                                    fontWeight: classOn ? 800 : 500,
                                    color: classOn ? ui.ink : ui.muted,
                                  }}
                                >
                                  <VisuallyHidden>{`${entry.code} `}</VisuallyHidden>
                                  {entry.name}
                                </span>
                              </UnstyledButton>
                            )
                          })}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </nav>
  )
}

/**
 * Layout for every curriculum page: the page header, the curricula tree on the
 * left and the page content on the right. Under the `sm` breakpoint the tree
 * collapses behind a "Browse curricula" button.
 */
export default function CurriculumShell({
  tree,
  selected,
  breadcrumbs,
  children,
}: CurriculumShellProps) {
  const wide = useMediaQuery('(min-width: 48em)', true)
  const [browsing, setBrowsing] = useState(false)
  const [creating, setCreating] = useState(false)

  const panel = <TreePanel tree={tree} selected={selected} onNew={() => setCreating(true)} />

  return (
    <Box px={{ base: 'md', sm: 'xl' }} py="xl" style={{ color: ui.ink }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <ShellHeader title="Curriculum" />

        <div
          style={{
            marginTop: 22,
            display: 'grid',
            gridTemplateColumns: wide ? '260px minmax(0, 1fr)' : 'minmax(0, 1fr)',
            gap: 20,
            alignItems: 'start',
          }}
        >
          {wide ? (
            <div style={{ position: 'sticky', top: 18 }}>{panel}</div>
          ) : (
            <div>
              <UnstyledButton
                onClick={() => setBrowsing((open) => !open)}
                aria-expanded={browsing}
                className={classes.dashed}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  color: ui.link,
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '9px 13px',
                }}
              >
                <PathIcon d="M4 6h16M4 12h10M4 18h13" size={14} strokeWidth={2.2} />
                {browsing ? 'Hide curricula' : 'Browse curricula'}
              </UnstyledButton>
              <Collapse expanded={browsing} mt="xs">
                {panel}
              </Collapse>
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <ShellCrumbs breadcrumbs={breadcrumbs} />
            {children}
          </div>
        </div>
      </div>

      <NewCurriculumModal opened={creating} onClose={() => setCreating(false)} />
    </Box>
  )
}
