import { useState } from 'react'
import { Button, Card, Tooltip } from '@mantine/core'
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
  detailsOpen = false,
}: {
  row: LevelClassRow
  levelId: number
  swimmingClass: Data.SwimmingClass | undefined
  term: Term | null
  canSchedule: boolean
  // The details shown open, with no "View details" toggle.
  detailsOpen?: boolean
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
        // Not scheduled this term: the curriculum class's content, no lessons yet.
        <ClassDetails content={row} rightAction={scheduleButton} alwaysOpen={detailsOpen} />
      )}

      {scheduling && term && (
        // Keyed by term: switching the page's term restarts the form on that term's dates.
        <ScheduleLessonsForm
          key={term.id}
          term={term}
          levelId={levelId}
          curriculumClassId={row.curriculumClassId}
          onClose={() => setScheduling(false)}
        />
      )}
    </Card>
  )
}
