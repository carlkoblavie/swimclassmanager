import { Fragment, useState, type ReactNode } from 'react'
import { useClickOutside } from '@mantine/hooks'
import {
  classes,
  PathIcon,
  paths,
  quietInput,
  SmallLabel,
  ui,
} from '~/components/curriculum/curriculum_ui'

export type SkillOption = { id: number; name: string; family: string }

/** The dropdown card under an inline search ("+ Add skill", "+ Add prerequisite"). */
export function MatchList({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        marginTop: 8,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        border: `1px solid ${ui.border}`,
        borderRadius: 10,
        padding: 6,
        background: '#fff',
        boxShadow: '0 4px 14px rgba(16,32,56,0.06)',
      }}
    >
      {children}
    </div>
  )
}

/** One submit row of a match list. Wrap it in the `Form` that adds the match. */
export function MatchButton({
  label,
  ariaLabel,
  processing,
}: {
  label: string
  ariaLabel: string
  processing: boolean
}) {
  return (
    <button
      type="submit"
      aria-label={ariaLabel}
      disabled={processing}
      className={classes.row}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        width: '100%',
        border: 0,
        background: 'transparent',
        borderRadius: 7,
        padding: '7px 9px',
        fontSize: 13,
        color: ui.ink,
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      {label}
      <PathIcon d={paths.plus} size={12} strokeWidth={2.6} color={ui.link} />
    </button>
  )
}

export type SkillGroup = {
  /** Shown as a heading when more than one group has skills. */
  label: string
  skills: SkillOption[]
  testId?: string
  /** List this group as soon as the search is opened, before anything is typed. */
  showWhenEmpty?: boolean
}

const MAX_MATCHES = 8

/**
 * The "+ Add skill" search: a quiet inline input followed by a list of
 * matches, grouped (for example the stage's skills first, then the rest of the
 * bank). `renderOption` renders the `Form` that adds one skill; call `done`
 * when it succeeds.
 */
export default function SkillSearch({
  groups,
  renderOption,
  chips,
}: {
  groups: SkillGroup[]
  renderOption: (skill: SkillOption, done: () => void) => ReactNode
  /** Chips shown before the input, on the same wrapping row. */
  chips?: ReactNode
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useClickOutside(() => setOpen(false))
  const term = query.trim().toLowerCase()

  const shown = groups
    .map((group) => ({
      ...group,
      matches: term
        ? group.skills.filter((skill) => skill.name.toLowerCase().includes(term))
        : group.showWhenEmpty
          ? group.skills
          : [],
    }))
    .map((group) => ({ ...group, matches: group.matches.slice(0, MAX_MATCHES) }))
  const headed = groups.filter((group) => group.skills.length > 0).length > 1
  const listed = shown.filter((group) => group.matches.length > 0)
  const visible = open && (term !== '' || listed.length > 0)
  const done = () => {
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={ref}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
        {chips}
        <input
          aria-label="Search skills"
          placeholder="+ Add skill"
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false)
            }
          }}
          onChange={(event) => {
            setQuery(event.currentTarget.value)
            setOpen(true)
          }}
          className={classes.quietInput}
          style={{
            ...quietInput,
            flex: 'none',
            width: 140,
            borderRadius: 20,
            padding: '6px 12px',
          }}
        />
      </div>
      {visible && (
        <MatchList>
          {listed.length === 0 && (
            <span style={{ fontSize: 13, color: ui.faint, padding: '6px 9px' }}>
              No matching skills
            </span>
          )}
          {listed.map((group) => (
            <Fragment key={group.label}>
              <div
                data-testid={group.testId}
                style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                {headed && (
                  <SmallLabel size={9.5} style={{ padding: '6px 9px 2px' }}>
                    {group.label}
                  </SmallLabel>
                )}
                {group.matches.map((skill) => (
                  <Fragment key={skill.id}>{renderOption(skill, done)}</Fragment>
                ))}
              </div>
            </Fragment>
          ))}
        </MatchList>
      )}
    </div>
  )
}
