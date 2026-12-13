import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  Anchor,
  Badge,
  Box,
  Button,
  Collapse,
  Divider,
  Group,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core'
import { IconArrowRight, IconChevronDown } from '@tabler/icons-react'
import { Link } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import type { LevelClassRow } from '~/types'

/** What a class teaches, read live from its curriculum class. */
type ClassContent = Pick<
  LevelClassRow,
  'name' | 'durationMinutes' | 'aim' | 'assessmentGoals' | 'skills' | 'prerequisites'
>

function MetaCell({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <Box p="sm" style={{ minWidth: 0 }}>
      <Text size="xs" tt="uppercase" c="gray.6" fw={800} lts="0.1em">
        {label}
      </Text>
      <Text fw={800} fz="lg" mt={6} truncate>
        {value}
      </Text>
      {note && (
        <Text c="dimmed" size="sm" mt={2} truncate>
          {note}
        </Text>
      )}
    </Box>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text size="xs" tt="uppercase" c="blue.7" fw={800} lts="0.1em">
      {children}
    </Text>
  )
}

function termLabel(swimmingClass: Data.SwimmingClass) {
  const term = swimmingClass.term
  if (!term) {
    return { value: 'Not set', note: undefined }
  }

  return {
    value: term.name,
    note: `${term.swimYearName ? `${term.swimYearName} · ` : ''}${term.startsOn.formatted} – ${term.endsOn.formatted}`,
  }
}

function lessonRange(swimmingClass: Data.SwimmingClass) {
  const lessons = swimmingClass.lessons
  if (lessons.length === 0) {
    return { count: 0, value: '0', note: 'No lessons yet' }
  }

  const first = lessons[0]
  const last = lessons[lessons.length - 1]
  return {
    count: lessons.length,
    value: String(lessons.length),
    note:
      first.id === last.id
        ? first.date.formatted
        : `${first.date.formatted} – ${last.date.formatted}`,
  }
}

function lessonInstructorSummary(swimmingClass: Data.SwimmingClass) {
  const lead = [
    ...new Set(
      swimmingClass.lessons
        .map((lesson) => lesson.leadInstructor?.label)
        .filter((label): label is string => Boolean(label))
    ),
  ]
  const supporting = [
    ...new Set(
      swimmingClass.lessons.flatMap((lesson) =>
        lesson.supportingInstructors.map((instructor) => instructor.label)
      )
    ),
  ]

  if (lead.length === 0 && supporting.length === 0) {
    return null
  }

  return [
    lead.length > 0 ? `Lead ${lead.join(', ')}` : null,
    supporting.length > 0 ? `supporting ${supporting.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * A class's content (aim, goals, skills, entry), collapsed behind "View details". Given a
 * scheduled `swimmingClass` it also shows that instance's term and lessons; given only
 * `content` (a curriculum class not scheduled this term) it shows the content alone.
 */
export default function ClassDetails({
  swimmingClass,
  content: contentOnly,
  rightAction,
  displayName,
  href,
  alwaysOpen = false,
}: (
  | { swimmingClass: Data.SwimmingClass; content?: never }
  | { swimmingClass?: never; content: ClassContent }
) & {
  rightAction?: ReactNode
  displayName?: string
  // When set, the class name links here (the class page).
  href?: string
  // The details shown open, with no "View details" toggle.
  alwaysOpen?: boolean
}) {
  const [toggledOpen, setOpen] = useState(false)
  const open = alwaysOpen || toggledOpen
  const content: ClassContent = swimmingClass ?? contentOnly
  const prerequisiteLabel = content.prerequisites
    .map((prerequisite) => prerequisite.name)
    .join(', ')
  const term = swimmingClass ? termLabel(swimmingClass) : null
  const lessons = swimmingClass ? lessonRange(swimmingClass) : null
  const lessonInstructors = swimmingClass ? lessonInstructorSummary(swimmingClass) : null
  const duration =
    typeof content.durationMinutes === 'number' ? `${content.durationMinutes} min` : null

  return (
    <Box mt="sm">
      <Group justify="space-between" align="flex-start" gap="sm" wrap="nowrap">
        <Group gap="xs" wrap="wrap">
          {href ? (
            <Anchor component={Link} href={href} fw={800} fz="lg" c="inherit">
              {displayName ?? content.name}
            </Anchor>
          ) : (
            <Text fw={800} fz="lg">
              {displayName ?? content.name}
            </Text>
          )}
          {swimmingClass?.isCancelled && (
            <Badge variant="light" color="red" size="sm">
              Cancelled
            </Badge>
          )}
        </Group>
        {rightAction}
      </Group>
      <Text c="dimmed" size="sm" mt={4}>
        {duration ?? 'Duration not set'} ·{' '}
        {lessons
          ? `${lessons.value} ${lessons.count === 1 ? 'lesson' : 'lessons'} · ${lessons.note}`
          : 'No lessons yet'}
      </Text>
      {content.aim && (
        <Group gap="xs" mt="sm" wrap="nowrap" align="flex-start">
          <Text c="yellow.7" fw={800} lh={1.4}>
            •
          </Text>
          <Text size="sm" c="gray.7">
            {content.aim}
          </Text>
        </Group>
      )}
      {!alwaysOpen && (
        <Button
          type="button"
          variant="subtle"
          color="blue"
          size="compact-sm"
          px={0}
          mt="sm"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setOpen((current) => !current)
          }}
          rightSection={
            <IconChevronDown
              size={15}
              style={{
                transform: open ? 'rotate(180deg)' : undefined,
                transition: 'transform 150ms ease',
              }}
            />
          }
        >
          {open ? 'Hide details' : 'View details'}
        </Button>
      )}

      <Collapse expanded={open}>
        <Box mt="xs" style={{ border: '1px solid var(--mantine-color-gray-2)' }}>
          <SimpleGrid
            cols={swimmingClass ? { base: 1, xs: 2, sm: 4 } : { base: 1, xs: 2 }}
            spacing={0}
            style={{ background: 'var(--mantine-color-gray-0)' }}
          >
            <MetaCell label="Duration" value={duration ?? 'Not set'} note="per lesson" />
            {swimmingClass && lessons && term && (
              <>
                <MetaCell
                  label="Lessons"
                  value={
                    swimmingClass.maxLessons
                      ? `${lessons.value} / ${swimmingClass.maxLessons}`
                      : lessons.value
                  }
                  note={lessons.note}
                />
                <MetaCell label="Term" value={term.value} note={term.note} />
              </>
            )}
            <MetaCell
              label="Skills"
              value={content.skills.length}
              note={`${content.skills.length === 1 ? 'skill' : 'skills'} covered`}
            />
          </SimpleGrid>

          <Box p={{ base: 'sm', sm: 'md' }}>
            <SectionLabel>Main objective</SectionLabel>
            <Text fw={800} fz={{ base: 'lg', sm: 'xl' }} mt="sm">
              {content.aim || 'Not set'}
            </Text>
          </Box>

          <Divider />

          <Group p={{ base: 'sm', sm: 'md' }} gap="xs" wrap="wrap">
            <Text size="xs" tt="uppercase" c="gray.6" fw={800} lts="0.1em">
              Entry
            </Text>
            <Text c="yellow.8" fw={700}>
              ●
            </Text>
            <Text c="yellow.8" fw={600}>
              {prerequisiteLabel ? `Must have cleared ${prerequisiteLabel}` : 'No pre-requisite'}
            </Text>
          </Group>

          <Divider />

          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={0}>
            <Box p={{ base: 'sm', sm: 'md' }}>
              <Group justify="space-between" align="baseline" mb="sm">
                <SectionLabel>Assessment goals</SectionLabel>
                <Text c="dimmed" size="sm">
                  {content.assessmentGoals.length}{' '}
                  {content.assessmentGoals.length === 1 ? 'goal' : 'goals'}
                </Text>
              </Group>
              {content.assessmentGoals.length > 0 ? (
                <Stack gap="xs">
                  {content.assessmentGoals.map((goal, index) => (
                    <Group key={`${goal}-${index}`} gap="xs" wrap="nowrap" align="flex-start">
                      <Box
                        bg="gray.1"
                        c="gray.7"
                        w={28}
                        h={28}
                        style={{
                          borderRadius: 8,
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Text fw={800}>{index + 1}</Text>
                      </Box>
                      <Text size="sm" pt={4}>
                        {goal}
                      </Text>
                    </Group>
                  ))}
                </Stack>
              ) : (
                <Text c="dimmed" size="sm">
                  No assessment goals set.
                </Text>
              )}
            </Box>

            <Box
              p={{ base: 'sm', sm: 'md' }}
              style={{ borderLeft: '1px solid var(--mantine-color-gray-2)' }}
            >
              <Group justify="space-between" align="baseline" mb="sm">
                <SectionLabel>Skills covered</SectionLabel>
                <Text c="dimmed" size="sm">
                  {content.skills.length} total
                </Text>
              </Group>
              {content.skills.length > 0 ? (
                <Group gap="xs">
                  {content.skills.map((skill) => (
                    <Box
                      key={skill.id}
                      px="sm"
                      py={6}
                      style={{
                        border: '1px solid var(--mantine-color-gray-2)',
                        borderRadius: 999,
                        background: 'var(--mantine-color-gray-0)',
                      }}
                    >
                      <Text size="sm" c="gray.7">
                        <Text span c="blue.5" mr={6}>
                          •
                        </Text>
                        {skill.name}
                      </Text>
                    </Box>
                  ))}
                </Group>
              ) : (
                <Text c="dimmed" size="sm">
                  No skills selected.
                </Text>
              )}
            </Box>
          </SimpleGrid>

          {swimmingClass && lessons && (
            <>
              <Divider />

              <Box p={{ base: 'sm', sm: 'md' }}>
                <Group justify="space-between" align="flex-end" gap="md">
                  <Box>
                    <Text fw={800}>
                      {lessons.count} {lessons.count === 1 ? 'lesson' : 'lessons'}
                    </Text>
                    {lessonInstructors && (
                      <Text c="dimmed" size="sm" mt={4}>
                        {lessonInstructors}
                      </Text>
                    )}
                  </Box>
                </Group>
                <Group justify="flex-end" mt="md">
                  {swimmingClass.lessons.length > 0 && (
                    <Anchor
                      component={Link}
                      href={urlFor('lessons.index', [], { qs: { classId: swimmingClass.id } })}
                      fw={700}
                    >
                      View lessons <IconArrowRight size={15} style={{ verticalAlign: 'middle' }} />
                    </Anchor>
                  )}
                </Group>
              </Box>
            </>
          )}
        </Box>
      </Collapse>
    </Box>
  )
}
