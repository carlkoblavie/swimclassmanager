import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Form } from '@adonisjs/inertia/react'
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { IconArrowDown, IconArrowUp, IconPlus } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { LessonPhaseOption } from '~/utils/lesson_phases'

const KEEP = { preserveScroll: true, preserveState: true }

/**
 * The organisation's lesson phases (Starter, Introduction, Main, Plenary by default): the
 * sections every lesson plan runs through. A section of School settings.
 */
export default function LessonPhasesSettings({ phases }: { phases: LessonPhaseOption[] }) {
  return (
    <Stack gap="sm">
      <div>
        <Title order={2} fz="h3">
          Lesson phases
        </Title>
        <Text c="dimmed" size="sm" maw="70ch">
          The sections every lesson plan runs through, in order. Instructors add activities from the
          activity bank to each phase. A phase with Numbered sets numbers its activities as Set 1,
          Set 2.
        </Text>
      </div>

      <Card padding={0}>
        <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.05em" p="md" px="lg">
          Lesson plan structure
        </Text>
        {phases.map((phase, index) => (
          <div key={`${phase.id}-${phase.name}-${phase.isActive}-${phase.numbered}`}>
            <Divider />
            <PhaseRow
              phase={phase}
              number={index + 1}
              first={index === 0}
              last={index === phases.length - 1}
            />
          </div>
        ))}
        <Divider />
        <Form route="lesson_phases.store" options={KEEP}>
          {({ processing, errors }) => (
            <Group gap="sm" p="md" px="lg" wrap="wrap">
              <TextInput
                name="name"
                aria-label="Add lesson phase"
                placeholder="Add a phase, such as Cool-down"
                error={errors.name}
                style={{ flex: '1 1 220px', minWidth: 0 }}
              />
              <Button
                type="submit"
                variant="light"
                loading={processing}
                leftSection={<IconPlus size={16} />}
              >
                Add phase
              </Button>
            </Group>
          )}
        </Form>
      </Card>
    </Stack>
  )
}

function PhaseRow({
  phase,
  number,
  first,
  last,
}: {
  phase: LessonPhaseOption
  number: number
  first: boolean
  last: boolean
}) {
  const [name, setName] = useState(phase.name)
  const [numbered, setNumbered] = useState(phase.numbered)
  const [isActive, setIsActive] = useState(phase.isActive)
  const [saving, setSaving] = useState(false)
  const changed =
    name.trim() !== phase.name || numbered !== phase.numbered || isActive !== phase.isActive

  const save = () =>
    router.patch(
      urlFor('lesson_phases.update', { id: phase.id }),
      { name, numbered, isActive },
      { ...KEEP, onStart: () => setSaving(true), onFinish: () => setSaving(false) }
    )
  const move = (direction: 'up' | 'down') =>
    router.post(urlFor('lesson_phases.move', { id: phase.id }), { direction }, KEEP)

  return (
    <Group
      data-testid={`lesson-phase-setting-${phase.name}`}
      gap="sm"
      p="md"
      px="lg"
      wrap="wrap"
      bg={phase.isActive ? undefined : 'gray.0'}
    >
      <Group gap="sm" wrap="nowrap" style={{ flex: '1 1 240px', minWidth: 0 }}>
        <Text c="dimmed" size="sm" w={20}>
          {number}.
        </Text>
        <TextInput
          aria-label={`Phase name ${phase.name}`}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          style={{ flex: 1, minWidth: 0 }}
        />
        {!phase.isActive && (
          <Badge variant="light" color="gray">
            Off
          </Badge>
        )}
      </Group>
      <Group gap="md" wrap="wrap" ml="auto" justify="flex-end">
        <Checkbox
          label="Numbered sets"
          aria-label={`Number ${phase.name} activities as sets`}
          checked={numbered}
          onChange={(event) => setNumbered(event.currentTarget.checked)}
        />
        <Switch
          label="On"
          aria-label={`${phase.name} on`}
          checked={isActive}
          onChange={(event) => setIsActive(event.currentTarget.checked)}
        />
        <Group gap={2} wrap="nowrap">
          <ActionIcon
            variant="subtle"
            color="gray"
            disabled={first}
            aria-label={`Move ${phase.name} up`}
            onClick={() => move('up')}
          >
            <IconArrowUp size={16} />
          </ActionIcon>
          <ActionIcon
            variant="subtle"
            color="gray"
            disabled={last}
            aria-label={`Move ${phase.name} down`}
            onClick={() => move('down')}
          >
            <IconArrowDown size={16} />
          </ActionIcon>
        </Group>
        <Button size="xs" disabled={!changed} loading={saving} onClick={save}>
          Save
        </Button>
      </Group>
    </Group>
  )
}
