import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Form } from '@adonisjs/inertia/react'
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { IconPencil, IconTrash } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import { Guard } from '~/utils/permissions'
import { LevelSummary } from '~/components/programs/level_pane'
import { programsHref } from '~/components/programs/programs_href'

/** Activate (drafts), Edit and Remove: program managers only. */
function ProgramActions({ program, termId }: { program: Data.Program; termId: number | null }) {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')

  return (
    <Group gap={4} justify="flex-end" wrap="nowrap">
      {!program.isActive && (
        <Form route="programs.update" routeParams={{ id: program.id }}>
          {({ processing }) => (
            <>
              <input type="hidden" name="intent" value="activate" />
              {termId !== null && <input type="hidden" name="termId" value={termId} />}
              <Button size="xs" color="green" type="submit" loading={processing}>
                Activate
              </Button>
            </>
          )}
        </Form>
      )}
      <Tooltip label="Edit program">
        <ActionIcon
          variant="subtle"
          aria-label="Edit"
          onClick={() =>
            router.visit(
              urlFor(
                'programs.edit',
                { id: program.id },
                termId !== null ? { qs: { termId } } : undefined
              )
            )
          }
        >
          <IconPencil size={16} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label="Remove program">
        <ActionIcon
          variant="subtle"
          color="red"
          aria-label={`Remove ${program.name}`}
          onClick={() => {
            setConfirmName('')
            setDeleteOpen(true)
          }}
        >
          <IconTrash size={16} />
        </ActionIcon>
      </Tooltip>
      <Modal
        opened={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${program.name}?`}
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            This permanently deletes <b>{program.name}</b> — all of its levels, stages, skills, and
            activities, and every class and lesson scheduled under it, across all schools. This
            cannot be undone.
          </Text>
          <TextInput
            label={`Type "${program.name}" to confirm`}
            value={confirmName}
            onChange={(event) => setConfirmName(event.currentTarget.value)}
            data-autofocus
          />
          <Group justify="flex-end" gap="sm">
            <Button type="button" variant="default" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              color="red"
              disabled={confirmName.trim() !== program.name}
              onClick={() =>
                router.delete(urlFor('programs.destroy', { id: program.id }), {
                  data: {
                    confirmName: confirmName.trim(),
                    ...(termId !== null ? { termId } : {}),
                  },
                })
              }
            >
              Delete program
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Group>
  )
}

/**
 * The right pane for a selected program: its description and status, the manager actions,
 * and its Levels as header rows linking to each Level.
 */
export default function ProgramPane({
  program,
  levelLessonCounts,
  termId,
}: {
  program: Data.Program
  // The selected term's lessons per Level, keyed by levelId.
  levelLessonCounts: Record<number, number>
  termId: number | null
}) {
  const levels = program.levels ?? []

  return (
    <Stack gap="md">
      <Card withBorder shadow="none" radius="md">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Box style={{ minWidth: 0 }}>
            <Group gap="xs">
              <Title order={2} fz="h3">
                {program.name}
              </Title>
              <Guard for="program.manage">
                {program.isActive ? (
                  <Badge variant="light" color="green" size="sm">
                    Active
                  </Badge>
                ) : (
                  <Badge variant="light" color="yellow" size="sm">
                    Draft
                  </Badge>
                )}
              </Guard>
            </Group>
            <Text size="sm" c="dimmed" mt={4} maw="70ch">
              {program.description}
            </Text>
          </Box>
          <Guard for="program.manage">
            <ProgramActions program={program} termId={termId} />
          </Guard>
        </Group>
      </Card>

      <Group gap="xs">
        <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.05em">
          Levels
        </Text>
        <Badge variant="light" color="gray" size="xs">
          {levels.length}
        </Badge>
      </Group>

      {levels.length === 0 ? (
        <Text size="sm" c="dimmed">
          This program has no levels yet.
        </Text>
      ) : (
        levels.map((level) => (
          <Card key={level.id} withBorder shadow="none" radius="md">
            <LevelSummary
              level={level}
              lessonCount={levelLessonCounts[level.id] ?? 0}
              href={programsHref({ levelId: level.id }, termId)}
            />
          </Card>
        ))
      )}
    </Stack>
  )
}
