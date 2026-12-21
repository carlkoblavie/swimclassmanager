import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Box, Button, Checkbox, Group, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { IconCalendar, IconClock } from '@tabler/icons-react'
import type { Data } from '@generated/data'

const WEEKDAYS = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '7', label: 'Sun' },
]

type Term = Data.SwimYear['terms'][number]

/** Today in the browser's timezone, as YYYY-MM-DD. */
function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/**
 * How many dates from `startDate` to `endDate` (inclusive, YYYY-MM-DD) fall on the ISO
 * weekdays (1 = Mon … 7 = Sun); mirrors the server's `lessonDatesInWindow`.
 */
export function countLessonDates(startDate: string, endDate: string, weekdays: string[]): number {
  const start = Date.parse(`${startDate}T00:00:00Z`)
  const end = Date.parse(`${endDate}T00:00:00Z`)
  if (Number.isNaN(start) || Number.isNaN(end) || weekdays.length === 0) {
    return 0
  }
  const allowed = new Set(weekdays.map(Number))
  let count = 0
  for (let day = start; day <= end; day += 86_400_000) {
    const isoWeekday = ((new Date(day).getUTCDay() + 6) % 7) + 1
    if (allowed.has(isoWeekday)) {
      count += 1
    }
  }
  return count
}

/**
 * Inline form under a stage's curriculum class row: schedules the class's lessons for the
 * page's term. The class instance is found or created by the server.
 */
export default function ScheduleLessonsForm({
  term,
  levelId,
  curriculumClassId,
  onClose,
}: {
  term: Term
  levelId: number
  curriculumClassId: number
  onClose: () => void
}) {
  // Lessons are not scheduled in the past: start at the later of today and the term's start
  // (a term that has ended keeps its own start, and the server refuses its dates anyway).
  const today = todayIso()
  const earliest = today > term.startsOn.raw && today <= term.endsOn.raw ? today : term.startsOn.raw
  const [startDate, setStartDate] = useState(earliest)
  const [endDate, setEndDate] = useState(term.endsOn.raw)
  const [weekdays, setWeekdays] = useState<string[]>([])
  const lessonCount = countLessonDates(startDate, endDate, weekdays)

  return (
    <Form
      route="lessons.store"
      options={{ preserveScroll: true, preserveState: true }}
      onSuccess={(page) => {
        // A refused schedule comes back as an error flash: keep the form open to adjust.
        const flash = page.props.flash as { error?: string } | undefined
        if (!flash?.error) {
          onClose()
        }
      }}
    >
      {({ errors, processing }) => (
        <Box
          p="sm"
          mt="sm"
          style={{
            border: '1px solid var(--mantine-color-gray-2)',
            borderRadius: 'var(--mantine-radius-md)',
            background: 'var(--mantine-color-gray-0)',
          }}
        >
          <input type="hidden" name="termId" value={term.id} />
          <input type="hidden" name="levelId" value={levelId} />
          <input type="hidden" name="curriculumClassId" value={curriculumClassId} />
          <Stack gap="sm">
            {/* Errors on the hidden fields have no input to show them under. */}
            {(errors.termId || errors.levelId || errors.curriculumClassId) && (
              <Text size="sm" c="red" role="alert">
                This class can&apos;t be scheduled for this term. Reload the page and try again.
              </Text>
            )}
            <Text size="sm" c="dimmed">
              {term.name} · {term.startsOn.formatted} – {term.endsOn.formatted}
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
              <TextInput
                type="date"
                name="startDate"
                label="Start date"
                value={startDate}
                onChange={(event) => setStartDate(event.currentTarget.value)}
                min={earliest}
                max={term.endsOn.raw}
                leftSection={<IconCalendar size={16} />}
                error={errors.startDate}
                required
              />
              <TextInput
                type="date"
                name="endDate"
                label="End date"
                value={endDate}
                onChange={(event) => setEndDate(event.currentTarget.value)}
                min={earliest}
                max={term.endsOn.raw}
                leftSection={<IconCalendar size={16} />}
                error={errors.endDate}
                required
              />
              <TextInput
                type="time"
                name="startTime"
                label="Start time"
                defaultValue="17:00"
                leftSection={<IconClock size={16} />}
                error={errors.startTime}
                required
              />
            </SimpleGrid>
            <Checkbox.Group
              label="Weekdays"
              error={errors.weekdays}
              value={weekdays}
              onChange={setWeekdays}
            >
              <Group gap="md" mt={6}>
                {WEEKDAYS.map((weekday) => (
                  <Checkbox
                    key={weekday.value}
                    name="weekdays[]"
                    value={weekday.value}
                    label={weekday.label}
                  />
                ))}
              </Group>
            </Checkbox.Group>
            <TextInput
              name="location"
              label="Location"
              placeholder="Optional"
              error={errors.location}
            />
            <Checkbox
              name="isMakeup"
              value="true"
              label="Make-up lessons"
              description="For children who joined mid-cycle. They count against each child's plan, not the class's lessons per cycle."
              error={errors.isMakeup}
            />
            <Group justify="space-between" gap="sm">
              <Text size="sm" c="dimmed" aria-live="polite">
                Creates {lessonCount} {lessonCount === 1 ? 'lesson' : 'lessons'}
              </Text>
              <Group gap="sm">
                <Button type="button" variant="default" size="xs" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" size="xs" loading={processing}>
                  Save
                </Button>
              </Group>
            </Group>
          </Stack>
        </Box>
      )}
    </Form>
  )
}
