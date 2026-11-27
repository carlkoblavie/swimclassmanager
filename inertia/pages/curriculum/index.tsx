import { useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { Button, Group } from '@mantine/core'
import { IconDownload, IconPlus } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import NewCurriculumModal from '~/components/curriculum/new_curriculum_modal'
import { IconTile, Panel, PathIcon, paths, ui } from '~/components/curriculum/curriculum_ui'

type PageProps = InertiaProps<{ tree: CurriculumTreeNode[] }>

export default function CurriculumIndex({ tree }: PageProps) {
  const [creating, setCreating] = useState(false)

  return (
    <CurriculumShell tree={tree} selected={{}} breadcrumbs={[]}>
      <Panel style={{ padding: '48px 24px' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
            textAlign: 'center',
          }}
        >
          <IconTile size={56} radius={16} bg="#eef3f9" fg="#3d6ea5">
            <PathIcon d={paths.stat.stages} size={26} strokeWidth={1.9} />
          </IconTile>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em' }}>
            No curricula yet
          </h2>
          <p style={{ margin: 0, maxWidth: 420, fontSize: 13.5, lineHeight: 1.5, color: ui.muted }}>
            A curriculum is an ordered ladder of stages, each made of classes from your library.
            Start with your first one, or import one from a Program Level.
          </p>
          <Group mt={4} gap="xs" justify="center">
            <Button
              radius="md"
              leftSection={<IconPlus size={16} />}
              onClick={() => setCreating(true)}
            >
              New curriculum
            </Button>
            <Button
              component={Link}
              href={urlFor('curriculum_imports.create')}
              variant="default"
              radius="md"
              leftSection={<IconDownload size={16} />}
            >
              Import from a Program
            </Button>
          </Group>
        </div>
      </Panel>
      <NewCurriculumModal opened={creating} onClose={() => setCreating(false)} />
    </CurriculumShell>
  )
}
