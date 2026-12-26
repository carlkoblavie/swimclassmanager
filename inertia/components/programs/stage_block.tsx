import { Link } from '@adonisjs/inertia/react'
import { Box, Card, Group, Stack, Text, Title } from '@mantine/core'
import type { Data } from '@generated/data'
import type { ProgramClassCard } from '~/types'
import { Guard } from '~/utils/permissions'
import { stageInstructorSummary } from '~/components/stage_instructors_modal'
import { programsHref } from '~/components/programs/programs_href'

type Stage = Data.Level['stages'][number]
type Term = Data.SwimYear['terms'][number]

/** What every class row needs to schedule: the selected term and this user's lead stages. */
export type ScheduleContext = {
  term: Term | null
  // Stages this user may schedule for; null = no per-stage restriction (managers).
  leadStageIds: number[] | null
}

/** One curriculum class as a card that opens its class selection. */
export function ClassCard({ card, href }: { card: ProgramClassCard; href: string }) {
  const lessons = card.lessonCount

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
        {card.name}
      </Text>
      {card.aim && (
        <Text size="xs" c="dimmed" lineClamp={1} mt={2}>
          {card.aim}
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
  cards,
  termId,
}: {
  stage: Stage
  levelId: number
  linked: boolean
  cards: ProgramClassCard[]
  termId: number | null
}) {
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

      {/* Instructors are only sent to staffing managers. */}
      <Guard for="class.manage">
        {stage.instructors !== undefined && (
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
              <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                Set on the curriculum stage
              </Text>
            </Group>
          </Card>
        )}
      </Guard>

      {!linked ? (
        <Text size="sm" c="dimmed">
          Link a curriculum to schedule classes
        </Text>
      ) : cards.length === 0 ? (
        <Text size="sm" c="dimmed">
          No classes in this stage yet.
        </Text>
      ) : (
        cards.map((card) => (
          <ClassCard
            key={card.curriculumClassId}
            card={card}
            href={programsHref({ levelId, classId: card.curriculumClassId }, termId)}
          />
        ))
      )}
    </Stack>
  )
}
