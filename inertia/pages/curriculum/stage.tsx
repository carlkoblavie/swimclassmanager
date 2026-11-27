import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import { ActionIcon, Badge, Button, Group, Modal, Paper, Stack, Text, Title } from '@mantine/core'
import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowUp,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import AddClassModal, { type LibraryClass } from '~/components/curriculum/add_class_modal'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: { id: number; name: string }
  stage: { id: number; name: string; num: number; total: number }
  placements: {
    id: number
    code: string
    name: string
    mainObjective: string | null
    durationMinutes: number
    lessonCount: number
    goalCount: number
    skillCount: number
  }[]
  library: LibraryClass[]
  nextCode: string
  warnings: { placementId: number; code: string; className: string }[]
}>

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

function PlacementMove({
  id,
  label,
  direction,
  disabled,
}: {
  id: number
  label: string
  direction: 'up' | 'down'
  disabled: boolean
}) {
  return (
    <Form route="curriculum_placements.update" routeParams={{ id }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="move" value={direction} />
          <ActionIcon
            type="submit"
            variant="default"
            aria-label={`Move ${label} ${direction}`}
            disabled={disabled}
            loading={processing}
          >
            {direction === 'up' ? <IconArrowUp size={14} /> : <IconArrowDown size={14} />}
          </ActionIcon>
        </>
      )}
    </Form>
  )
}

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

export default function CurriculumStagePage({
  tree,
  curriculum,
  stage,
  placements,
  library,
  nextCode,
  warnings,
}: PageProps) {
  const warned = new Set(warnings.map((warning) => warning.placementId))
  const [deleting, setDeleting] = useState(false)
  const [adding, setAdding] = useState(false)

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
            {placements.length === 0 && (
              <Text size="sm" c="dimmed">
                No classes yet
              </Text>
            )}
            {placements.map((entry, index) => (
              <Paper key={entry.id} withBorder radius="md" p="md">
                <Group justify="space-between" align="flex-start" wrap="nowrap">
                  <div style={{ minWidth: 0 }}>
                    <Text fw={700}>
                      <Text span c="blue" fw={800}>
                        {entry.code}
                      </Text>{' '}
                      {entry.name}
                    </Text>
                    {warned.has(entry.id) && (
                      <Badge
                        data-testid="placement-warning"
                        color="yellow"
                        variant="light"
                        leftSection={<IconAlertTriangle size={12} />}
                        mt={4}
                      >
                        Needs attention
                      </Badge>
                    )}
                    {entry.mainObjective && (
                      <Text size="sm" c="dimmed">
                        {entry.mainObjective}
                      </Text>
                    )}
                    <Text size="xs" c="dimmed" mt={4}>
                      {`${entry.durationMinutes} min · ${plural(entry.lessonCount, 'lesson', 'lessons')} · ${plural(entry.goalCount, 'goal', 'goals')} · ${plural(entry.skillCount, 'skill', 'skills')}`}
                    </Text>
                  </div>
                  <Group gap={6} wrap="nowrap">
                    <PlacementMove
                      id={entry.id}
                      label={`${entry.code} ${entry.name}`}
                      direction="up"
                      disabled={index === 0}
                    />
                    <PlacementMove
                      id={entry.id}
                      label={`${entry.code} ${entry.name}`}
                      direction="down"
                      disabled={index === placements.length - 1}
                    />
                    <Button
                      component={Link}
                      href={urlFor('curriculum_placements.show', { id: entry.id })}
                      variant="light"
                      size="xs"
                    >
                      Open
                    </Button>
                  </Group>
                </Group>
              </Paper>
            ))}
            <Button
              variant="light"
              leftSection={<IconPlus size={16} />}
              w="fit-content"
              onClick={() => setAdding(true)}
            >
              Add class {nextCode}
            </Button>
          </Stack>
        </Paper>
      </Stack>

      <AddClassModal
        opened={adding}
        onClose={() => setAdding(false)}
        stageId={stage.id}
        code={nextCode}
        library={library}
      />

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
