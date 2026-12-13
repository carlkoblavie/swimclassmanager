import { useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { Box, Button, Card, Group, Stack, Text, Title } from '@mantine/core'
import { IconUsersGroup } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import type { LevelClassRow } from '~/types'
import { Guard } from '~/utils/permissions'
import StageInstructorsModal from '~/components/stage_instructors_modal'
import { programsHref } from '~/components/programs/programs_href'

type Stage = Data.Level['stages'][number]
type Term = Data.SwimYear['terms'][number]

/** What every class row needs to schedule: the selected term and this user's lead stages. */
export type ScheduleContext = {
  term: Term | null
  // Stages this user may schedule for; null = no per-stage restriction (managers).
  leadStageIds: number[] | null
}

const LEAD_ROLE = 1

function stageInstructorSummary(instructors: Stage['instructors']): string {
  if (!instructors || instructors.length === 0) {
    return 'No instructors assigned'
  }
  const lead = instructors.find((instructor) => instructor.role === LEAD_ROLE)
  const assistants = instructors.filter((instructor) => instructor.role !== LEAD_ROLE)
  const parts = [
    lead ? `Lead: ${lead.label}` : 'No lead',
    assistants.length > 0
      ? `Assistants: ${assistants.map((assistant) => assistant.label).join(', ')}`
      : null,
  ].filter(Boolean)
  return parts.join(' · ')
}

/** One curriculum class as a card that opens its class selection. */
export function ClassCard({
  row,
  swimmingClass,
  href,
}: {
  row: LevelClassRow
  // The selected term's live instance, if scheduled (and visible to this user).
  swimmingClass: Data.SwimmingClass | undefined
  href: string
}) {
  const lessons = swimmingClass?.lessons.length ?? 0

  return (
    <Card
      component={Link}
      href={href}
      withBorder
      shadow="none"
      radius="md"
      padding="sm"
      style={{ textDecoration: 'none', color: 'inherit' }}
    >
      <Text fw={800} size="sm" c="aqua.8">
        {row.name}
      </Text>
      {row.aim && (
        <Text size="xs" c="dimmed" lineClamp={1} mt={2}>
          {row.aim}
        </Text>
      )}
      <Text size="xs" fw={600} c="dimmed" mt={4}>
        {lessons === 0
          ? 'No lessons this term'
          : `${lessons} ${lessons === 1 ? 'lesson' : 'lessons'} this term`}
      </Text>
    </Card>
  )
}

/** A plain stage heading above its class cards: "1 Starter". */
export function StageHeading({ stage }: { stage: Stage }) {
  return (
    <Text size="sm" fw={800}>
      <Text span c="dimmed" fw={700} mr={6}>
        {stage.position}
      </Text>
      {stage.name}
    </Text>
  )
}

/**
 * One Level stage on its own: its header and the instructors panel (class managers), then
 * its curriculum classes as cards that open each class.
 */
export default function StageBlock({
  stage,
  levelId,
  linked,
  rows,
  instances,
  termId,
  instructorOptions,
  pendingInstructorOptions,
}: {
  stage: Stage
  levelId: number
  linked: boolean
  rows: LevelClassRow[]
  // The selected term's class instances in this Level, keyed by curriculum class.
  instances: Map<number, Data.SwimmingClass>
  termId: number | null
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
}) {
  const [instructorsOpen, setInstructorsOpen] = useState(false)

  return (
    <Stack gap="md" component="section" aria-label={stage.name}>
      <Card withBorder shadow="none" radius="md">
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <Box style={{ minWidth: 0, flex: 1 }}>
            <Title order={2} fz="h3">
              <Text span inherit c="dimmed" mr={8}>
                {stage.position}
              </Text>
              {stage.name}
            </Title>
            {stage.description && (
              <Text size="sm" c="dimmed" mt={4}>
                {stage.description}
              </Text>
            )}
          </Box>
        </Group>
      </Card>

      <Guard for="class.manage">
        <Card withBorder shadow="none" padding="sm" radius="md">
          <Group justify="space-between" wrap="nowrap" align="center">
            <Box style={{ minWidth: 0 }}>
              <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.1em">
                Instructors
              </Text>
              <Text size="sm" mt={2} truncate>
                {stageInstructorSummary(stage.instructors)}
              </Text>
            </Box>
            <Button
              type="button"
              variant="light"
              size="xs"
              leftSection={<IconUsersGroup size={15} />}
              onClick={() => setInstructorsOpen(true)}
              style={{ flexShrink: 0 }}
            >
              Manage
            </Button>
          </Group>
        </Card>
        <StageInstructorsModal
          opened={instructorsOpen}
          stageId={stage.id}
          stageName={stage.name}
          current={stage.instructors}
          instructorOptions={instructorOptions}
          pendingInstructorOptions={pendingInstructorOptions}
          onClose={() => setInstructorsOpen(false)}
        />
      </Guard>

      {!linked ? (
        <Text size="sm" c="dimmed">
          Link a curriculum to schedule classes
        </Text>
      ) : rows.length === 0 ? (
        <Text size="sm" c="dimmed">
          No classes in this stage yet.
        </Text>
      ) : (
        rows.map((row) => (
          <ClassCard
            key={row.curriculumClassId}
            row={row}
            swimmingClass={instances.get(row.curriculumClassId)}
            href={programsHref({ levelId, classId: row.curriculumClassId }, termId)}
          />
        ))
      )}
    </Stack>
  )
}
