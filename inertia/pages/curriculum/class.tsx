import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import {
  Anchor,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { IconChevronLeft, IconChevronRight, IconPencil, IconTrash } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'

type Neighbour = { placementId: number; code: string; name: string } | null

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: { id: number; name: string }
  stage: { id: number; num: number; name: string }
  placement: { id: number; code: string }
  curriculumClass: {
    id: number
    name: string
    durationMinutes: number
    mainObjective: string | null
  }
  previous: Neighbour
  next: Neighbour
  usedIn: { curriculumId: number; curriculumName: string; placementId: number; code: string }[]
}>

function SectionLabel({ children }: { children: string }) {
  return (
    <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
      {children}
    </Text>
  )
}

function FactTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card withBorder radius="md" padding="md">
      <SectionLabel>{label}</SectionLabel>
      <Text fz={24} fw={700} lh={1.3}>
        {value}
      </Text>
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
    </Card>
  )
}

function NeighbourLink({
  neighbour,
  direction,
}: {
  neighbour: NonNullable<Neighbour>
  direction: 'previous' | 'next'
}) {
  return (
    <Card
      component={Link}
      href={urlFor('curriculum_placements.show', { id: neighbour.placementId })}
      withBorder
      radius="md"
      padding="sm"
      style={{ flex: 1 }}
    >
      <Group
        gap="xs"
        wrap="nowrap"
        justify={direction === 'next' ? 'flex-end' : 'flex-start'}
        ta={direction === 'next' ? 'right' : 'left'}
      >
        {direction === 'previous' && <IconChevronLeft size={16} />}
        <div>
          <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
            {direction === 'previous' ? 'Previous' : 'Next'}
          </Text>
          <Text size="sm" fw={700}>
            {neighbour.code} {neighbour.name}
          </Text>
        </div>
        {direction === 'next' && <IconChevronRight size={16} />}
      </Group>
    </Card>
  )
}

export default function CurriculumClassPage({
  tree,
  curriculum,
  stage,
  placement,
  curriculumClass,
  previous,
  next,
  usedIn,
}: PageProps) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const title = `${placement.code} ${curriculumClass.name}`

  return (
    <CurriculumShell
      tree={tree}
      selected={{ curriculumId: curriculum.id, stageId: stage.id, placementId: placement.id }}
      breadcrumbs={[
        { label: 'Curriculum', href: urlFor('curricula.index') },
        { label: curriculum.name, href: urlFor('curricula.show', { id: curriculum.id }) },
        {
          label: `Stage ${stage.num} · ${stage.name}`,
          href: urlFor('curriculum_stages.show', { id: stage.id }),
        },
        { label: title },
      ]}
    >
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Text size="xs" tt="uppercase" fw={800} c="blue" style={{ letterSpacing: 1.4 }}>
              Class
            </Text>
            <Title order={1}>{title}</Title>
            <Text c="dimmed">{curriculumClass.durationMinutes} min</Text>
          </div>
          <Group gap="xs" wrap="nowrap">
            <Button
              variant="default"
              leftSection={<IconPencil size={16} />}
              onClick={() => setEditing(true)}
            >
              Edit details
            </Button>
            <Button
              variant="light"
              color="red"
              leftSection={<IconTrash size={16} />}
              onClick={() => setRemoving(true)}
            >
              Remove from stage
            </Button>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <FactTile label="Duration" value={`${curriculumClass.durationMinutes} min`} />
          <FactTile label="Lessons" value="0" note="0 min total" />
          <FactTile label="Skills" value="0" />
        </SimpleGrid>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="xs">
            <SectionLabel>Main objective</SectionLabel>
            <Text size="sm" c={curriculumClass.mainObjective ? undefined : 'dimmed'}>
              {curriculumClass.mainObjective ?? 'Nothing written yet'}
            </Text>
          </Stack>
        </Paper>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="xs">
            <SectionLabel>Pre-requisites</SectionLabel>
            <Text size="sm" c="dimmed">
              No pre-requisite
            </Text>
          </Stack>
        </Paper>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="xs">
            <SectionLabel>Used in</SectionLabel>
            {usedIn.map((usage) => (
              <Text key={usage.placementId} size="sm">
                <Anchor
                  component={Link}
                  href={urlFor('curriculum_placements.show', { id: usage.placementId })}
                >
                  {usage.curriculumName}
                </Anchor>{' '}
                <Text span c="dimmed">
                  as {usage.code}
                </Text>
              </Text>
            ))}
          </Stack>
        </Paper>

        <Group gap="md" grow align="stretch">
          {previous ? <NeighbourLink neighbour={previous} direction="previous" /> : <div />}
          {next ? <NeighbourLink neighbour={next} direction="next" /> : <div />}
        </Group>
      </Stack>

      <Modal opened={editing} onClose={() => setEditing(false)} title="Edit class" centered>
        <Form
          route="curriculum_classes.update"
          routeParams={{ id: curriculumClass.id }}
          onSuccess={() => setEditing(false)}
        >
          {({ processing, errors }) => (
            <Stack gap="sm">
              <Text size="xs" c="dimmed">
                This class is shared: changes show in every curriculum that uses it.
              </Text>
              <TextInput
                name="name"
                label="Name"
                defaultValue={curriculumClass.name}
                required
                error={errors.name}
              />
              <NumberInput
                name="durationMinutes"
                label="Duration (minutes)"
                defaultValue={curriculumClass.durationMinutes}
                min={1}
                max={600}
                required
                error={errors.durationMinutes}
              />
              <Textarea
                name="mainObjective"
                label="Main objective"
                defaultValue={curriculumClass.mainObjective ?? ''}
                autosize
                minRows={3}
                error={errors.mainObjective}
              />
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Save changes
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>

      <Modal
        opened={removing}
        onClose={() => setRemoving(false)}
        title="Remove from stage"
        centered
      >
        <Form route="curriculum_placements.destroy" routeParams={{ id: placement.id }}>
          {({ processing }) => (
            <Stack gap="sm">
              <Text size="sm">
                Remove {title} from stage {stage.num}? The class stays in the library.
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setRemoving(false)}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Remove
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>
    </CurriculumShell>
  )
}
