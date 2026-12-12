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
                defaultValue={term.startsOn.raw}
                min={term.startsOn.raw}
                max={term.endsOn.raw}
                leftSection={<IconCalendar size={16} />}
                error={errors.startDate}
                required
              />
              <TextInput
                type="date"
                name="endDate"
                label="End date"
                defaultValue={term.endsOn.raw}
                min={term.startsOn.raw}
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
            <Checkbox.Group label="Weekdays" error={errors.weekdays}>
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
            <Group justify="flex-end" gap="sm">
              <Button type="button" variant="default" size="xs" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="xs" loading={processing}>
                Save
              </Button>
            </Group>
          </Stack>
        </Box>
      )}
    </Form>
  )
}
