import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import { Button, Group, Modal, NumberInput, Stack, TextInput } from '@mantine/core'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import {
  addAction,
  classes,
  Panel,
  PathIcon,
  paths,
  plural,
  quietInput,
  SmallLabel,
  ui,
} from '~/components/curriculum/curriculum_ui'

type LibraryClass = {
  id: number
  name: string
  durationMinutes: number
  lessonsCount: number | null
  skillCount: number
  goalCount: number
  usedIn: { curriculumId: number; curriculumName: string; placementId: number; code: string }[]
}

type PageProps = InertiaProps<{ tree: CurriculumTreeNode[]; classes: LibraryClass[] }>

export default function CurriculumLibrary({ tree, classes: library }: PageProps) {
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const needle = search.trim().toLowerCase()
  const matches = library.filter((entry) => entry.name.toLowerCase().includes(needle))

  return (
    <CurriculumShell
      tree={tree}
      selected={{ library: true }}
      breadcrumbs={[{ label: 'Class library' }]}
    >
      <Panel>
        <div
          style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <SmallLabel>Class library</SmallLabel>
          <span style={{ fontSize: 12, color: ui.faint }}>
            {plural(library.length, 'class', 'classes')}
          </span>
          <button
            type="button"
            className={classes.row}
            style={{ ...addAction, marginLeft: 'auto' }}
            onClick={() => setCreating(true)}
          >
            + New class
          </button>
        </div>
        <div style={{ padding: '0 20px 14px' }}>
          <input
            aria-label="Search the library"
            placeholder="Search classes"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            className={classes.quietInput}
            style={{ ...quietInput, width: '100%' }}
          />
        </div>

        {library.length === 0 && (
          <div
            style={{
              padding: '20px',
              borderTop: `1px solid ${ui.divider}`,
              fontSize: 13.5,
              color: ui.faint,
            }}
          >
            No classes yet. Create one here, or add one to a stage.
          </div>
        )}
        {library.length > 0 && matches.length === 0 && (
          <div
            style={{
              padding: '20px',
              borderTop: `1px solid ${ui.divider}`,
              fontSize: 13.5,
              color: ui.faint,
            }}
          >
            No classes match.
          </div>
        )}
        {matches.map((entry) => (
          <div
            key={entry.id}
            data-testid="library-row"
            style={{
              padding: '13px 20px',
              borderTop: `1px solid ${ui.divider}`,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <Link
                href={urlFor('curriculum_classes.show', { id: entry.id })}
                className={classes.link}
                style={{
                  fontSize: 14.5,
                  fontWeight: 800,
                  color: ui.ink,
                  textDecoration: 'none',
                }}
              >
                {entry.name}
              </Link>
              <div style={{ marginTop: 2, fontSize: 12.5, color: ui.muted }}>
                {`${plural(entry.skillCount, 'skill', 'skills')} · ${plural(entry.goalCount, 'goal', 'goals')} · ${entry.durationMinutes} min · ${entry.lessonsCount === null ? 'lessons not set' : plural(entry.lessonsCount, 'lesson', 'lessons')}`}
              </div>
            </div>
            <div
              style={{
                flex: '1 1 220px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <SmallLabel size={10} color={ui.muted}>
                Used in
              </SmallLabel>
              {entry.usedIn.length === 0 && (
                <span style={{ fontSize: 13, color: ui.faint }}>Not placed</span>
              )}
              {entry.usedIn.map((usage) => (
                <Link
                  key={usage.placementId}
                  href={urlFor('curriculum_placements.show', { id: usage.placementId })}
                  className={classes.link}
                  style={{ fontSize: 13, fontWeight: 600, color: ui.link, textDecoration: 'none' }}
                >
                  {`${usage.curriculumName} · ${usage.code}`}
                </Link>
              ))}
            </div>
            <PathIcon d={paths.chevronRight} size={13} strokeWidth={2.4} color="#aab6c7" />
          </div>
        ))}
      </Panel>

      <Modal opened={creating} onClose={() => setCreating(false)} title="New class" centered>
        <Form route="curriculum_classes.store" resetOnSuccess onSuccess={() => setCreating(false)}>
          {({ processing, errors }) => (
            <Stack gap="sm">
              <TextInput
                name="name"
                label="Class name"
                placeholder="Floating basics"
                required
                error={errors.name}
              />
              <NumberInput
                name="durationMinutes"
                label="Duration (minutes)"
                defaultValue={45}
                min={1}
                max={600}
                required
                error={errors.durationMinutes}
              />
              <NumberInput
                name="lessonsCount"
                label="Number of lessons"
                description="Lessons this class runs per cycle"
                min={1}
                max={200}
                required
                error={errors.lessonsCount}
              />
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Create class
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>
    </CurriculumShell>
  )
}
