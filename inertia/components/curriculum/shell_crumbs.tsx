import { Fragment } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { classes, PathIcon, paths, ui } from '~/components/curriculum/curriculum_ui'

export type Breadcrumb = { label: string; href?: string }

/** Breadcrumbs above the right pane of a tree layout; the last crumb is the current page. */
export default function ShellCrumbs({ breadcrumbs }: { breadcrumbs: Breadcrumb[] }) {
  if (breadcrumbs.length === 0) {
    return null
  }
  return (
    <nav aria-label="Breadcrumb" style={{ marginBottom: 12 }}>
      <ol
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          listStyle: 'none',
          margin: 0,
          padding: 0,
          fontSize: 12.5,
        }}
      >
        {breadcrumbs.map((crumb, index) => {
          const last = index === breadcrumbs.length - 1
          const text = {
            overflowWrap: 'anywhere',
            minWidth: 0,
            maxWidth: 320,
            display: 'inline-block',
          } as const
          return (
            <Fragment key={`${index}-${crumb.label}`}>
              <li style={{ display: 'inline-flex', minWidth: 0 }}>
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    title={crumb.label}
                    className={classes.link}
                    style={{ ...text, fontWeight: 600, color: ui.muted, textDecoration: 'none' }}
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    title={crumb.label}
                    aria-current={last ? 'page' : undefined}
                    style={{ ...text, fontWeight: 700, color: ui.ink }}
                  >
                    {crumb.label}
                  </span>
                )}
              </li>
              {!last && (
                <li aria-hidden="true" style={{ display: 'inline-flex' }}>
                  <PathIcon d={paths.chevronRight} size={11} strokeWidth={2.6} color="#aab6c7" />
                </li>
              )}
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
