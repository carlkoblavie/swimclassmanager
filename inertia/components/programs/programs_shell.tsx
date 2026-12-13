import { useState, type ReactNode } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { router, usePage } from '@inertiajs/react'
import { Box, Collapse, Select, UnstyledButton, VisuallyHidden } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import type { Data } from '@generated/data'
import ShellCrumbs, { type Breadcrumb } from '~/components/curriculum/shell_crumbs'
import ShellHeader from '~/components/curriculum/shell_header'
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
import type { ProgramTreeNode, ProgramTreeSelection } from '~/types'
import { programsHref } from '~/components/programs/programs_href'

export type ProgramsShellProps = {
  tree: ProgramTreeNode[]
  termOptions: Data.SwimYear[]
  selectedTermId: number | null
  selected: ProgramTreeSelection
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

/** Tree keys on the path to the selected node: `p:<programId>`, `l:<levelId>`, `s:<stageId>`. */
function selectedPath(tree: ProgramTreeNode[], selected: ProgramTreeSelection): Set<string> {
  const keys = new Set<string>()
  for (const program of tree) {
    for (const level of program.levels) {
      for (const stage of level.stages) {
        const classHere =
          level.id === selected.levelId &&
          selected.curriculumClassId !== undefined &&
          stage.classes.some((entry) => entry.curriculumClassId === selected.curriculumClassId)
        if (stage.id === selected.stageId || classHere) {
          keys.add(`s:${stage.id}`)
          keys.add(`l:${level.id}`)
          keys.add(`p:${program.id}`)
        }
      }
      if (level.id === selected.levelId) {
        keys.add(`l:${level.id}`)
        keys.add(`p:${program.id}`)
      }
    }
    if (program.id === selected.programId) {
      keys.add(`p:${program.id}`)
    }
  }
  return keys
}

/** Show/hide the children of a tree node. */
function Toggle({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <UnstyledButton
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
      className={classes.row}
      style={{
        flex: 'none',
        display: 'flex',
        padding: 4,
        borderRadius: 6,
        color: ui.faint,
      }}
    >
      <PathIcon d={open ? paths.chevronDown : paths.chevronRight} size={12} strokeWidth={2.4} />
    </UnstyledButton>
  )
}

function TreePanel({
  tree,
  selected,
  termId,
}: Pick<ProgramsShellProps, 'tree' | 'selected'> & { termId: number | null }) {
  const [open, setOpen] = useState(() => selectedPath(tree, selected))
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })

  return (
    <nav
      aria-label="Programs"
      style={{
        background: '#fff',
        border: `1px solid ${ui.border}`,
        borderRadius: 16,
        boxShadow: ui.shadow,
        overflow: 'hidden',
      }}
    >
      <div style={{ padding: '13px 16px', borderBottom: `1px solid ${ui.divider}` }}>
        <SmallLabel>Programs</SmallLabel>
      </div>
      <div style={{ padding: 8 }}>
        {tree.map((program, index) => {
          const programOpen = open.has(`p:${program.id}`)
          const programOn = program.id === selected.programId && !selected.levelId
          return (
            <div key={program.id}>
              <div style={{ ...rowBase, gap: 2 }}>
                {program.levels.length > 0 ? (
                  <Toggle
                    open={programOpen}
                    label={program.name}
                    onToggle={() => toggle(`p:${program.id}`)}
                  />
                ) : (
                  <span aria-hidden="true" style={{ flex: 'none', width: 20 }} />
                )}
                <UnstyledButton
                  component={Link}
                  href={programsHref({ programId: program.id }, termId)}
                  title={program.name}
                  className={classes.row}
                  aria-current={programOn ? 'page' : undefined}
                  style={{
                    ...rowBase,
                    minWidth: 0,
                    gap: 10,
                    padding: '7px 8px',
                    borderRadius: 9,
                    background: programOn ? ui.tile : 'transparent',
                  }}
                >
                  <IconTile
                    size={24}
                    radius={7}
                    bg={programOpen ? '#eef3f9' : 'transparent'}
                    fg={programOpen ? '#3d6ea5' : ui.faint}
                  >
                    <PathIcon d={curriculumIcon(index)} size={13} />
                  </IconTile>
                  <span
                    style={{
                      ...truncate,
                      flex: 1,
                      fontSize: 13.5,
                      fontWeight: programOpen ? 800 : 500,
                      color: programOpen ? ui.ink : ui.label,
                    }}
                  >
                    {program.name}
                  </span>
                  {!program.active && (
                    <span style={{ flex: 'none', fontSize: 11, fontWeight: 700, color: ui.faint }}>
                      Draft
                    </span>
                  )}
                </UnstyledButton>
              </div>
              {programOpen && (
                <div
                  style={{
                    margin: '2px 0 6px 14px',
                    paddingLeft: 6,
                    borderLeft: '1px solid #e6eef8',
                  }}
                >
                  {program.levels.map((level) => {
                    const levelOpen = open.has(`l:${level.id}`)
                    const levelOn = level.id === selected.levelId && !selected.stageId
                    const levelHere = levelOn && !selected.curriculumClassId
                    return (
                      <div key={level.id}>
                        <div style={{ ...rowBase, gap: 2 }}>
                          <Toggle
                            open={levelOpen}
                            label={level.name}
                            onToggle={() => toggle(`l:${level.id}`)}
                          />
                          <UnstyledButton
                            component={Link}
                            href={programsHref({ levelId: level.id }, termId)}
                            title={level.name}
                            className={classes.row}
                            aria-current={levelHere ? 'page' : undefined}
                            style={{
                              ...rowBase,
                              minWidth: 0,
                              padding: '6px 8px',
                              borderRadius: 8,
                              background: levelHere ? ui.tile : 'transparent',
                            }}
                          >
                            <span
                              style={{
                                ...truncate,
                                flex: 1,
                                fontSize: 13,
                                fontWeight: levelOpen ? 800 : 600,
                                color: levelOpen ? ui.ink : ui.label,
                              }}
                            >
                              {level.name}
                            </span>
                          </UnstyledButton>
                        </div>
                        {levelOpen && (
                          <div style={{ margin: '1px 0 4px 14px' }}>
                            {level.stages.length === 0 && (
                              <p
                                style={{
                                  margin: 0,
                                  padding: '4px 8px 4px 22px',
                                  fontSize: 12,
                                  color: ui.muted,
                                }}
                              >
                                No curriculum linked
                              </p>
                            )}
                            {level.stages.map((stage) => {
                              const stageOpen = open.has(`s:${stage.id}`)
                              const stageOn =
                                stage.id === selected.stageId && !selected.curriculumClassId
                              return (
                                <div key={stage.id}>
                                  <div style={{ ...rowBase, gap: 2 }}>
                                    <Toggle
                                      open={stageOpen}
                                      label={stage.name}
                                      onToggle={() => toggle(`s:${stage.id}`)}
                                    />
                                    <UnstyledButton
                                      component={Link}
                                      href={programsHref(
                                        { levelId: level.id, stageId: stage.id },
                                        termId
                                      )}
                                      aria-current={stageOn ? 'page' : undefined}
                                      title={stage.name}
                                      className={classes.row}
                                      style={{
                                        ...rowBase,
                                        minWidth: 0,
                                        gap: 8,
                                        padding: '5px 8px',
                                        borderRadius: 8,
                                        background: stageOn ? ui.tile : 'transparent',
                                      }}
                                    >
                                      <span
                                        aria-hidden="true"
                                        style={{
                                          flex: 'none',
                                          minWidth: 12,
                                          fontSize: 11.5,
                                          fontWeight: 700,
                                          color: ui.faint,
                                          textAlign: 'right',
                                        }}
                                      >
                                        {stage.position}
                                      </span>
                                      <span
                                        style={{
                                          ...truncate,
                                          flex: 1,
                                          fontSize: 12.5,
                                          fontWeight: stageOpen ? 800 : 600,
                                          color: stageOpen ? ui.ink : ui.label,
                                        }}
                                      >
                                        {stage.name}
                                      </span>
                                      <span style={{ flex: 'none', fontSize: 11, color: ui.faint }}>
                                        {stage.classes.length}
                                        <VisuallyHidden>
                                          {` ${stage.classes.length === 1 ? 'class' : 'classes'}`}
                                        </VisuallyHidden>
                                      </span>
                                    </UnstyledButton>
                                  </div>
                                  {stageOpen &&
                                    stage.classes.map((entry) => {
                                      const classOn =
                                        level.id === selected.levelId &&
                                        entry.curriculumClassId === selected.curriculumClassId
                                      return (
                                        <UnstyledButton
                                          component={Link}
                                          key={entry.curriculumClassId}
                                          href={programsHref(
                                            {
                                              levelId: level.id,
                                              classId: entry.curriculumClassId,
                                            },
                                            termId
                                          )}
                                          title={entry.name}
                                          aria-current={classOn ? 'page' : undefined}
                                          data-testid="program-tree-class"
                                          className={classes.row}
                                          style={{
                                            ...rowBase,
                                            gap: 8,
                                            padding: '4px 8px 4px 26px',
                                            borderRadius: 8,
                                            background: classOn ? ui.tile : 'transparent',
                                          }}
                                        >
                                          <span
                                            style={{
                                              ...truncate,
                                              flex: 1,
                                              fontSize: 12,
                                              fontWeight: classOn ? 800 : 500,
                                              color: classOn ? ui.ink : ui.muted,
                                            }}
                                          >
                                            {entry.name}
                                          </span>
                                          {entry.hasLessons && (
                                            <span
                                              title="Lessons this term"
                                              style={{
                                                flex: 'none',
                                                width: 6,
                                                height: 6,
                                                borderRadius: 3,
                                                background: ui.faint,
                                              }}
                                            >
                                              <VisuallyHidden>Lessons this term</VisuallyHidden>
                                            </span>
                                          )}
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
              )}
            </div>
          )
        })}
      </div>
    </nav>
  )
}

/** The term picker above the tree: reloads the current page for the chosen term. */
function TermPicker({
  termOptions,
  selectedTermId,
}: Pick<ProgramsShellProps, 'termOptions' | 'selectedTermId'>) {
  const { url } = usePage()
  const terms = termOptions.flatMap((swimYear) => swimYear.terms)
  const data = termOptions.map((swimYear) => ({
    group: swimYear.name,
    items: swimYear.terms.map((term) => ({ value: String(term.id), label: term.name })),
  }))

  return (
    <Select
      label="Term"
      placeholder={terms.length === 0 ? 'No terms yet' : 'Choose a term'}
      data={data}
      value={selectedTermId !== null ? String(selectedTermId) : null}
      disabled={terms.length === 0}
      allowDeselect={false}
      mb="sm"
      onChange={(termId) => {
        if (!termId) {
          return
        }
        // Keep the selection (and any other query) and switch the term only.
        const [path, query = ''] = url.split('?')
        const params = new URLSearchParams(query)
        params.set('termId', termId)
        router.get(
          `${path}?${params.toString()}`,
          {},
          { preserveState: true, preserveScroll: true }
        )
      }}
    />
  )
}

/**
 * Layout for every Programs page: the page header, the term picker and the
 * Program → Level → stage → class tree on the left, the selected item on the
 * right. Under the `sm` breakpoint the tree collapses behind a "Browse
 * programs" button.
 */
export default function ProgramsShell({
  tree,
  termOptions,
  selectedTermId,
  selected,
  breadcrumbs,
  children,
}: ProgramsShellProps) {
  const wide = useMediaQuery('(min-width: 48em)', true)
  const [browsing, setBrowsing] = useState(false)

  // Remount on a new selection so the tree opens the path to it.
  const selectionKey = `${selected.programId}-${selected.levelId}-${selected.stageId}-${selected.curriculumClassId}`
  const panel = (
    <TreePanel key={selectionKey} tree={tree} selected={selected} termId={selectedTermId} />
  )
  const picker = <TermPicker termOptions={termOptions} selectedTermId={selectedTermId} />

  return (
    <Box px={{ base: 'md', sm: 'xl' }} py="xl" style={{ color: ui.ink }}>
      <div style={{ maxWidth: 1260, margin: '0 auto' }}>
        <ShellHeader title="Programs" />

        <div
          style={{
            marginTop: 22,
            display: 'grid',
            gridTemplateColumns: wide ? '320px minmax(0, 1fr)' : 'minmax(0, 1fr)',
            gap: 20,
            alignItems: 'start',
          }}
        >
          {wide ? (
            <div style={{ position: 'sticky', top: 18, minWidth: 0 }}>
              {picker}
              {panel}
            </div>
          ) : (
            <div style={{ minWidth: 0 }}>
              {picker}
              <UnstyledButton
                onClick={() => setBrowsing((isOpen) => !isOpen)}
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
                {browsing ? 'Hide programs' : 'Browse programs'}
              </UnstyledButton>
              <Collapse expanded={browsing} mt="xs">
                {panel}
              </Collapse>
            </div>
          )}
          <section aria-label="Details" style={{ minWidth: 0 }}>
            <ShellCrumbs breadcrumbs={breadcrumbs} />
            {children}
          </section>
        </div>
      </div>
    </Box>
  )
}
