import { Link } from '@adonisjs/inertia/react'
import { Button } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import {
  classes,
  curriculumIcon,
  IconTile,
  Panel,
  PathIcon,
  plural,
  ui,
} from '~/components/curriculum/curriculum_ui'
import { Guard } from '~/utils/permissions'
import { programsHref } from '~/components/programs/programs_href'

/** The Programs landing pane: a short intro and a card per program. */
export default function ProgramsLanding({
  programs,
  termId,
}: {
  programs: Data.Program.Variants['forCard'][]
  termId: number | null
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Panel style={{ padding: '20px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em' }}>
              Swim programs
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 13.5, lineHeight: 1.5, color: ui.muted }}>
              Programs, their Levels and each Level&apos;s stages and classes. Pick one in the tree
              or below to see it here.
            </p>
          </div>
          <Guard for="program.manage">
            <Button
              component={Link}
              href={urlFor('programs.create')}
              radius="md"
              leftSection={<IconPlus size={16} />}
            >
              Create program
            </Button>
          </Guard>
        </div>
      </Panel>

      {programs.length === 0 ? (
        <Panel style={{ padding: '32px 24px', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 13.5, color: ui.muted }}>No programs yet.</p>
        </Panel>
      ) : (
        <ul
          aria-label="Programs"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 12,
          }}
        >
          {programs.map((program, index) => (
            <li key={program.id} style={{ minWidth: 0 }}>
              <Link
                href={programsHref({ programId: program.id }, termId)}
                className={classes.card}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  height: '100%',
                  padding: '16px 18px',
                  background: '#fff',
                  border: `1px solid ${ui.border}`,
                  borderRadius: 14,
                  boxShadow: ui.shadow,
                  textDecoration: 'none',
                  color: ui.ink,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <IconTile size={30} radius={9} bg="#eef3f9" fg="#3d6ea5">
                    <PathIcon d={curriculumIcon(index)} size={15} />
                  </IconTile>
                  <span
                    title={program.name}
                    style={{
                      overflowWrap: 'anywhere',
                      minWidth: 0,
                      flex: 1,
                      fontSize: 15,
                      fontWeight: 800,
                    }}
                  >
                    {program.name}
                  </span>
                  {!program.isActive && (
                    <span style={{ flex: 'none', fontSize: 11, fontWeight: 700, color: ui.faint }}>
                      Draft
                    </span>
                  )}
                </span>
                {program.description && (
                  <span
                    style={{
                      fontSize: 13,
                      lineHeight: 1.45,
                      color: ui.body,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {program.description}
                  </span>
                )}
                <span style={{ marginTop: 'auto', fontSize: 12, fontWeight: 700, color: ui.faint }}>
                  {plural(program.levelCount, 'Level', 'Levels')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
