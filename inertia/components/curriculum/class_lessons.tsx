import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconChevronRight,
  IconPencil,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react'

export type LessonActivity = { id: number; name: string; durationMinutes: number | null }
export type Lesson = { id: number; title: string; activities: LessonActivity[] }
export type ActivityOption = { id: number; name: string; category: string }

function MoveButton({
  route,
  id,
  direction,
  label,
  disabled,
}: {
  route: 'curriculum_class_lessons.update' | 'curriculum_lesson_activities.update'
  id: number
  direction: 'up' | 'down'
  label: string
  disabled: boolean
}) {
  return (
    <Form route={route} routeParams={{ id }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="move" value={direction === 'up' ? 'earlier' : 'later'} />
          <ActionIcon
            type="submit"
            variant="default"
            aria-label={label}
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

function LessonActivities({
  lesson,
  activityOptions,
}: {
  lesson: Lesson
  activityOptions: ActivityOption[]
}) {
  const [query, setQuery] = useState('')
  const taken = new Set(lesson.activities.map((entry) => entry.name))
  const needle = query.trim().toLowerCase()
  const matches = needle
    ? activityOptions
        .filter((option) => !taken.has(option.name) && option.name.toLowerCase().includes(needle))
        .slice(0, 8)
    : []

  return (
    <Stack gap="xs" pl="md">
      <div data-testid={`lesson-activities-${lesson.id}`}>
        <Stack gap="xs">
          {lesson.activities.length === 0 && (
            <Text size="sm" c="dimmed">
              No activities yet
            </Text>
          )}
          {lesson.activities.map((entry, index) => (
            <Group key={entry.id} justify="space-between" wrap="nowrap">
              <Text size="sm">
                <Text span c="dimmed">
                  {index + 1}.
                </Text>{' '}
                <Text span>{entry.name}</Text>
                {entry.durationMinutes ? (
                  <Text span size="xs" c="dimmed">
                    {` · ${entry.durationMinutes} min`}
                  </Text>
                ) : null}
              </Text>
              <Group gap={4} wrap="nowrap">
                <MoveButton
                  route="curriculum_lesson_activities.update"
                  id={entry.id}
                  direction="up"
                  label={`Move activity up ${entry.name}`}
                  disabled={index === 0}
                />
                <MoveButton
                  route="curriculum_lesson_activities.update"
                  id={entry.id}
                  direction="down"
                  label={`Move activity down ${entry.name}`}
                  disabled={index === lesson.activities.length - 1}
                />
                <Form route="curriculum_lesson_activities.destroy" routeParams={{ id: entry.id }}>
                  <ActionIcon
                    type="submit"
                    variant="subtle"
                    color="gray"
                    aria-label={`Remove activity ${entry.name}`}
                  >
                    <IconX size={16} />
                  </ActionIcon>
                </Form>
              </Group>
            </Group>
          ))}
        </Stack>
      </div>
      <TextInput
        label="Search activities"
        placeholder="Search the activity bank"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {needle && matches.length === 0 && (
        <Text size="sm" c="dimmed">
          No matching activities
        </Text>
      )}
      {matches.map((option) => (
        <Form
          key={option.id}
          route="curriculum_lesson_activities.store"
          routeParams={{ lessonId: lesson.id }}
          onSuccess={() => setQuery('')}
        >
          {({ processing }) => (
            <>
              <input type="hidden" name="schoolActivityId" value={option.id} />
              <Button
                type="submit"
                variant="default"
                fullWidth
                justify="space-between"
                loading={processing}
                aria-label={`Add activity ${option.name}`}
                rightSection={<IconPlus size={16} />}
              >
                {`${option.name} · ${option.category}`}
              </Button>
            </>
          )}
        </Form>
      ))}
    </Stack>
  )
}

export default function ClassLessons({
  classId,
  lessons,
  activityOptions,
}: {
  classId: number
  lessons: Lesson[]
  activityOptions: ActivityOption[]
}) {
  const [openIds, setOpenIds] = useState<number[]>([])
  const [editingId, setEditingId] = useState<number | null>(null)

  function toggle(id: number) {
    setOpenIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
    )
  }

  return (
    <Paper withBorder radius="md" p="lg">
      <Stack gap="sm">
        <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
          {`Lessons · ${lessons.length}`}
        </Text>
        {lessons.length === 0 && (
          <Text size="sm" c="dimmed">
            No lessons yet
          </Text>
        )}
        {lessons.map((lesson, index) => {
          const open = openIds.includes(lesson.id)
          return (
            <Card key={lesson.id} withBorder radius="md" padding="sm">
              <Stack gap="sm">
                {editingId === lesson.id ? (
                  <Form
                    route="curriculum_class_lessons.update"
                    routeParams={{ id: lesson.id }}
                    onSuccess={() => setEditingId(null)}
                  >
                    {({ processing, errors }) => (
                      <Group gap="xs" align="flex-end" wrap="nowrap">
                        <TextInput
                          name="title"
                          label="Lesson title"
                          defaultValue={lesson.title}
                          required
                          error={errors.title}
                          style={{ flex: 1 }}
                        />
                        <Button type="submit" loading={processing}>
                          Save lesson
                        </Button>
                        <Button variant="default" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                      </Group>
                    )}
                  </Form>
                ) : (
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="xs" wrap="nowrap">
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={`${open ? 'Hide' : 'Show'} lesson ${index + 1}`}
                        aria-expanded={open}
                        onClick={() => toggle(lesson.id)}
                      >
                        {open ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
                      </ActionIcon>
                      <Text size="sm" fw={600} data-testid={`lesson-title-${index + 1}`}>
                        {lesson.title}
                      </Text>
                      <Badge variant="light" color="gray">
                        {lesson.activities.length === 1
                          ? '1 activity'
                          : `${lesson.activities.length} activities`}
                      </Badge>
                    </Group>
                    <Group gap={4} wrap="nowrap">
                      <MoveButton
                        route="curriculum_class_lessons.update"
                        id={lesson.id}
                        direction="up"
                        label={`Move lesson ${index + 1} up`}
                        disabled={index === 0}
                      />
                      <MoveButton
                        route="curriculum_class_lessons.update"
                        id={lesson.id}
                        direction="down"
                        label={`Move lesson ${index + 1} down`}
                        disabled={index === lessons.length - 1}
                      />
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={`Edit lesson ${index + 1}`}
                        onClick={() => setEditingId(lesson.id)}
                      >
                        <IconPencil size={16} />
                      </ActionIcon>
                      <Form
                        route="curriculum_class_lessons.destroy"
                        routeParams={{ id: lesson.id }}
                      >
                        <ActionIcon
                          type="submit"
                          variant="subtle"
                          color="red"
                          aria-label={`Delete lesson ${index + 1}`}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Form>
                    </Group>
                  </Group>
                )}
                {open && <LessonActivities lesson={lesson} activityOptions={activityOptions} />}
              </Stack>
            </Card>
          )
        })}
        <Form route="curriculum_class_lessons.store" routeParams={{ classId }} resetOnSuccess>
          {({ processing, errors }) => (
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <TextInput
                name="title"
                label="New lesson"
                placeholder="Lesson title"
                error={errors.title}
                style={{ flex: 1 }}
              />
              <Button type="submit" loading={processing} leftSection={<IconPlus size={16} />}>
                Add lesson
              </Button>
            </Group>
          )}
        </Form>
      </Stack>
    </Paper>
  )
}
