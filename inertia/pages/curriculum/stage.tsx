import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Button, Group, Modal, Paper, Stack, Text, Title } from '@mantine/core'
import { IconArrowDown, IconArrowUp, IconTrash } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: { id: number; name: string }
  stage: { id: number; name: string; num: number; total: number }
}>

function MoveButton({
  stageId,
  move,
  disabled,
}: {
  stageId: number
  move: 'earlier' | 'later'
  disabled: boolean
}) {
  return (
    <Form route="curriculum_stages.update" routeParams={{ id: stageId }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="move" value={move} />
          <Button
            type="submit"
            variant="default"
            size="xs"
            disabled={disabled}
            loading={processing}
            leftSection={
              move === 'earlier' ? <IconArrowUp size={14} /> : <IconArrowDown size={14} />
            }
          >
            {move === 'earlier' ? 'Move earlier' : 'Move later'}
          </Button>
        </>
      )}
    </Form>
  )
}

export default function CurriculumStagePage({ tree, curriculum, stage }: PageProps) {
  const [deleting, setDeleting] = useState(false)

  return (
    <CurriculumShell
      tree={tree}
      selected={{ curriculumId: curriculum.id, stageId: stage.id }}
      breadcrumbs={[
        { label: 'Curriculum', href: urlFor('curricula.index') },
        { label: curriculum.name, href: urlFor('curricula.show', { id: curriculum.id }) },
        { label: `Stage ${stage.num} · ${stage.name}` },
      ]}
    >
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Text size="xs" tt="uppercase" fw={800} c="blue" style={{ letterSpacing: 1.4 }}>
              Stage {stage.num} of {stage.total}
            </Text>
            <Title order={1}>{stage.name}</Title>
          </div>
          <Group gap="xs" wrap="nowrap">
            <MoveButton stageId={stage.id} move="earlier" disabled={stage.num <= 1} />
            <MoveButton stageId={stage.id} move="later" disabled={stage.num >= stage.total} />
            <Button
              variant="light"
              color="red"
              size="xs"
              leftSection={<IconTrash size={14} />}
              onClick={() => setDeleting(true)}
            >
              Delete
            </Button>
          </Group>
        </Group>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="sm">
            <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
              Classes in order
            </Text>
            <Text size="sm" c="dimmed">
              No classes yet
            </Text>
          </Stack>
        </Paper>
      </Stack>

      <Modal opened={deleting} onClose={() => setDeleting(false)} title="Delete stage" centered>
        <Form route="curriculum_stages.destroy" routeParams={{ id: stage.id }}>
          {({ processing }) => (
            <Stack gap="sm">
              <Text size="sm">
                Delete {stage.name}? Its placements are removed. Library classes are kept.
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Delete stage
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>
    </CurriculumShell>
  )
}
