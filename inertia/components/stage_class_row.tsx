import { useState } from 'react'
import { Box, Button, Card, Group, Text, Tooltip } from '@mantine/core'
import { IconCalendarPlus } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import type { LevelClassRow } from '~/types'
import { Guard } from '~/utils/permissions'
import ClassDetails from '~/components/class_details'
import ScheduleLessonsForm from '~/components/schedule_lessons_form'

type Term = Data.SwimYear['terms'][number]

/**
 * One curriculum class of a Level stage: its scheduled instance for the selected term (if
 * any) and, for those allowed, the inline Schedule lessons form.
 */
export default function StageClassRow({
  row,
  levelId,
  swimmingClass,
  term,
  canSchedule,
}: {
  row: LevelClassRow
  levelId: number
  swimmingClass: Data.SwimmingClass | undefined
  term: Term | null
  canSchedule: boolean
}) {
  const [scheduling, setScheduling] = useState(false)

  const scheduleButton = canSchedule ? (
    <Guard for="lesson.generate">
      <Tooltip label="Add a term to this swim year first" disabled={term !== null}>
        {/* A disabled button fires no hover events: the span carries the tooltip. */}
        <span style={{ flexShrink: 0 }}>
          <Button
            type="button"
            variant={scheduling ? 'filled' : 'light'}
            size="xs"
            leftSection={<IconCalendarPlus size={15} />}
            disabled={term === null}
            onClick={() => setScheduling((current) => !current)}
            style={{ flexShrink: 0 }}
          >
            Schedule lessons
          </Button>
        </span>
      </Tooltip>
    </Guard>
  ) : null

  return (
    <Card withBorder shadow="none" padding="md" radius="md">
      {swimmingClass ? (
        <ClassDetails
          swimmingClass={swimmingClass}
          displayName={row.name}
          href={urlFor('swimming_classes.show', { id: swimmingClass.id })}
          rightAction={scheduleButton}
        />
      ) : (
        <Group justify="space-between" gap="sm" wrap="nowrap" align="flex-start">
          <Box style={{ minWidth: 0 }}>
            <Text fw={800} fz="lg">
              {row.name}
            </Text>
            <Text c="dimmed" size="sm" mt={4}>
              {row.durationMinutes} min · No lessons yet
            </Text>
          </Box>
          {scheduleButton}
        </Group>
      )}

      {scheduling && term && (
        <ScheduleLessonsForm
          term={term}
          levelId={levelId}
          curriculumClassId={row.curriculumClassId}
          onClose={() => setScheduling(false)}
        />
      )}
    </Card>
  )
}
