import { useEffect, useMemo, useState } from 'react'
import { router, usePage } from '@inertiajs/react'
import { Form, Link } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import {
  ActionIcon,
  Box,
  Button,
  Card,
  Checkbox,
  Container,
  Group,
  Menu,
  Modal,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import {
  IconAdjustments,
  IconCalendar,
  IconCopy,
  IconList,
  IconDots,
  IconEye,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import EditLessonInstructorsDrawer from '~/components/edit_lesson_instructors_drawer'
import AttendanceDrawer from '~/components/attendance_drawer'
import { Guard, useCan } from '~/utils/permissions'

type PageProps = InertiaProps<{
  classes: Data.SwimmingClass[]
  selectedClassId: number | null
  // Stages this user may generate for; null = no per-stage restriction (managers).
  leadStageIds: number[] | null
}>

type Lesson = Data.SwimmingClass['lessons'][number]

/** Where a lesson's plan stands: no activities yet, or its review state. */
function PlanStatus({ lesson }: { lesson: Lesson }) {
  const { label, color } =
    lesson.activities.length === 0
      ? { label: 'Not planned', color: 'gray.4' }
      : lesson.plan.status === 'approved'
        ? { label: 'Approved', color: 'teal.6' }
        : lesson.plan.status === 'submitted'
          ? { label: 'Waiting for review', color: 'yellow.6' }
          : lesson.plan.reviewNote
            ? { label: 'Sent back', color: 'orange.6' }
            : { label: 'Draft', color: 'gray.6' }
  return (
    <span className="members-status">
      <span
        className="members-dot"
        style={{ background: `var(--mantine-color-${color.replace('.', '-')})` }}
        aria-hidden
      />
      {label}
    </span>
  )
}

type ActivityFilter = 'all' | 'with-activities' | 'without-activities'

type LessonFilters = {
  levelId: string
  stageId: string
  classId: string
  startDate: string
  endDate: string
  activityStatus: ActivityFilter
}

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function parseIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) {
    return null
  }
  return new Date(Date.UTC(year, month - 1, day))
}

function endTime(startTime: string, durationMinutes: number | null) {
  const [hours, minutes] = startTime.split(':').map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !durationMinutes) {
    return null
  }
  const total = hours * 60 + minutes + durationMinutes
  const endHours = Math.floor((total % (24 * 60)) / 60)
  const endMinutes = total % 60
  return `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`
}

function formatClock(value: string | null | undefined) {
  if (!value) {
    return null
  }
  const [hours, minutes] = value.split(':').map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return value
  }
  const period = hours >= 12 ? 'pm' : 'am'
  const displayHours = hours % 12 || 12
  return `${displayHours}:${String(minutes).padStart(2, '0')} ${period}`
}

function classLabel(swimmingClass: Data.SwimmingClass) {
  return [swimmingClass.level?.programName, swimmingClass.level?.name, swimmingClass.stage?.name]
    .filter(Boolean)
    .join(' · ')
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function monthLabel(rawDate: string) {
  const date = parseIsoDate(rawDate)
  if (!date) {
    return 'Scheduled lessons'
  }
  return `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`.toUpperCase()
}

function lessonDateLabel(rawDate: string) {
  const date = parseIsoDate(rawDate)
  if (!date) {
    return rawDate
  }
  return `${WEEKDAY_NAMES[date.getUTCDay()]} ${date.getUTCDate()} ${SHORT_MONTH_NAMES[date.getUTCMonth()]}`
}

function groupedLessons(lessons: Data.SwimmingClass['lessons']) {
  const groups = new Map<string, Data.SwimmingClass['lessons']>()
  for (const lesson of lessons) {
    const label = monthLabel(lesson.date.raw)
    groups.set(label, [...(groups.get(label) ?? []), lesson])
  }
  return [...groups.entries()]
}

function levelOptionsFor(classes: Data.SwimmingClass[]) {
  const levels = new Map<number, string>()
  for (const swimmingClass of classes) {
    if (swimmingClass.level) {
      levels.set(swimmingClass.level.id, swimmingClass.level.name)
    }
  }
  return [...levels.entries()]
    .map(([id, name]) => ({ value: String(id), label: name }))
    .toSorted((a, b) => a.label.localeCompare(b.label))
}

function stageOptionsFor(classes: Data.SwimmingClass[], levelId: string) {
  const stages = new Map<number, string>()
  for (const swimmingClass of classes) {
    if (String(swimmingClass.levelId) !== levelId) {
      continue
    }
    if (swimmingClass.stage) {
      stages.set(swimmingClass.stage.id, swimmingClass.stage.name)
    }
  }
  return [...stages.entries()]
    .map(([id, name]) => ({ value: String(id), label: name }))
    .toSorted((a, b) => a.label.localeCompare(b.label))
}

export default function LessonsIndex({ classes, selectedClassId, leadStageIds }: PageProps) {
  const { props } = usePage()
  const userPermissions = (props.userPermissions as string[] | undefined) ?? []
  const canGenerateLessons = userPermissions.includes('lesson.generate')
  // Scheduling lives on the Programs page, which program.manage or lesson.generate opens.
  const canSchedule =
    userPermissions.includes('program.manage') || userPermissions.includes('lesson.generate')
  const lockedClass = selectedClassId
    ? classes.find((swimmingClass) => swimmingClass.id === selectedClassId)
    : undefined
  const initialLevelId = String(lockedClass?.levelId ?? levelOptionsFor(classes)[0]?.value ?? '')
  const initialStageId = initialLevelId
    ? String(lockedClass?.levelStageId ?? stageOptionsFor(classes, initialLevelId)[0]?.value ?? '')
    : ''
  const initialClassId = String(lockedClass?.id ?? classes[0]?.id ?? '')
  const [classId, setClassId] = useState(initialClassId)
  const [levelFilter, setLevelFilter] = useState(initialLevelId)
  const [stageFilter, setStageFilter] = useState(initialStageId)
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')
  const [filterActivityStatus, setFilterActivityStatus] = useState<ActivityFilter>('all')
  const [appliedFilters, setAppliedFilters] = useState<LessonFilters>({
    levelId: initialLevelId,
    stageId: initialStageId,
    classId: initialClassId,
    startDate: '',
    endDate: '',
    activityStatus: 'all',
  })
  const [copySourceLessonId, setCopySourceLessonId] = useState<number | null>(null)
  const [copyTargetLessonIds, setCopyTargetLessonIds] = useState<number[]>([])
  const [editingLessonId, setEditingLessonId] = useState<number | null>(null)
  const [removingLesson, setRemovingLesson] = useState<Lesson | null>(null)
  const canEditLessons = useCan('lesson.edit')
  const canManageActivities = useCan('lesson.activities.manage')
  const canRemoveLessons = useCan('class.manage')
  const [attendanceLessonId, setAttendanceLessonId] = useState<number | null>(null)
  const levelOptions = useMemo(() => levelOptionsFor(classes), [classes])
  const stageOptions = useMemo(() => stageOptionsFor(classes, levelFilter), [classes, levelFilter])
  const visibleClasses = useMemo(
    () =>
      classes.filter(
        (swimmingClass) =>
          String(swimmingClass.levelId) === levelFilter &&
          String(swimmingClass.levelStageId) === stageFilter
      ),
    [classes, levelFilter, stageFilter]
  )
  const selectedClass = classes.find(
    (swimmingClass) => String(swimmingClass.id) === appliedFilters.classId
  )
  // Only the lead of a stage (or a manager) may edit its lessons; supporting
  // instructors are read-only. leadStageIds === null means manager.
  const canManageSelectedClass = selectedClass
    ? leadStageIds === null || leadStageIds.includes(selectedClass.levelStageId)
    : false
  const copyTargetLessons = selectedClass
    ? classes.flatMap((swimmingClass) =>
        swimmingClass.levelStageId === selectedClass.levelStageId
          ? swimmingClass.lessons
              .filter((lesson) => lesson.activities.length === 0)
              .map((lesson) => ({ lesson, swimmingClass }))
          : []
      )
    : []

  useEffect(() => {
    if (lockedClass) {
      return
    }
    if (levelOptions.length === 0 && levelFilter !== '') {
      setLevelFilter('')
      return
    }
    if (levelOptions.length > 0 && !levelOptions.some((option) => option.value === levelFilter)) {
      setLevelFilter(levelOptions[0].value)
    }
  }, [levelFilter, levelOptions, lockedClass])

  useEffect(() => {
    if (lockedClass) {
      return
    }
    if (stageOptions.length === 0 && stageFilter !== '') {
      setStageFilter('')
      return
    }
    if (stageOptions.length > 0 && !stageOptions.some((option) => option.value === stageFilter)) {
      setStageFilter(stageOptions[0].value)
    }
  }, [lockedClass, stageFilter, stageOptions])

  useEffect(() => {
    if (lockedClass) {
      return
    }
    if (!visibleClasses.some((swimmingClass) => String(swimmingClass.id) === classId)) {
      setClassId(String(visibleClasses[0]?.id ?? ''))
    }
  }, [classId, lockedClass, visibleClasses])

  const filteredLessons = useMemo(() => {
    if (!selectedClass) {
      return []
    }

    return selectedClass.lessons.filter((lesson) => {
      if (appliedFilters.startDate && lesson.date.raw < appliedFilters.startDate) {
        return false
      }
      if (appliedFilters.endDate && lesson.date.raw > appliedFilters.endDate) {
        return false
      }
      if (appliedFilters.activityStatus === 'with-activities' && lesson.activities.length === 0) {
        return false
      }
      if (appliedFilters.activityStatus === 'without-activities' && lesson.activities.length > 0) {
        return false
      }
      return true
    })
  }, [appliedFilters, selectedClass])

  const applyFilters = () => {
    setAppliedFilters({
      levelId: levelFilter,
      stageId: stageFilter,
      classId,
      startDate: filterStartDate,
      endDate: filterEndDate,
      activityStatus: filterActivityStatus,
    })
  }

  const clearFilters = () => {
    setLevelFilter(initialLevelId)
    setStageFilter(initialStageId)
    setClassId(initialClassId)
    setFilterStartDate('')
    setFilterEndDate('')
    setFilterActivityStatus('all')
    setAppliedFilters({
      levelId: initialLevelId,
      stageId: initialStageId,
      classId: initialClassId,
      startDate: '',
      endDate: '',
      activityStatus: 'all',
    })
  }

  const openCopyActivities = (lessonId: number) => {
    setCopySourceLessonId(lessonId)
    setCopyTargetLessonIds([])
  }

  const toggleCopyTarget = (lessonId: number) => {
    setCopyTargetLessonIds((current) =>
      current.includes(lessonId) ? current.filter((id) => id !== lessonId) : [...current, lessonId]
    )
  }

  const toggleAllEmptyCopyTargets = () => {
    const emptyLessonIds = copyTargetLessons.map(({ lesson }) => lesson.id)
    setCopyTargetLessonIds((current) =>
      current.length === emptyLessonIds.length ? [] : emptyLessonIds
    )
  }

  const scheduledStart = selectedClass?.startTime?.raw ?? '17:00'
  const editingLesson =
    selectedClass?.lessons.find((lesson) => lesson.id === editingLessonId) ?? null

  return (
    <Container size="lg" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start">
          <div>
            <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.16em">
              Lessons
            </Text>
            <Title order={1}>Lessons</Title>
            <Text c="dimmed" size="sm" maw={720}>
              Review lessons by class, date range, and activity status.
            </Text>
          </div>
        </Group>

        {classes.length === 0 && (
          <Card withBorder shadow="none" radius="md">
            <Text fw={700}>
              {canGenerateLessons ? 'No classes available' : 'No lessons assigned to you yet'}
            </Text>
            <Text c="dimmed" size="sm">
              {canSchedule
                ? 'Schedule lessons from a stage on the Programs page.'
                : 'Lessons assigned to you will appear here.'}
            </Text>
          </Card>
        )}

        {classes.length > 0 && (
          <Card withBorder shadow="none" radius="md" padding="md">
            <Stack gap="md">
              <Group justify="space-between" align="flex-end">
                <Box>
                  <Text fw={800}>Filter lessons</Text>
                  <Text size="sm" c="dimmed">
                    Choose a class and narrow the lesson list before applying all filters.
                  </Text>
                </Box>
              </Group>
              <SimpleGrid minColWidth="min(100%, 17rem)" autoFlow="auto-fit" spacing="md">
                <NativeSelect
                  label="Level"
                  value={levelFilter}
                  onChange={(event) => {
                    const nextLevelId = event.currentTarget.value
                    setLevelFilter(nextLevelId)
                    setStageFilter(stageOptionsFor(classes, nextLevelId)[0]?.value ?? '')
                  }}
                  data={levelOptions}
                />
                <NativeSelect
                  label="Stage"
                  value={stageFilter}
                  onChange={(event) => setStageFilter(event.currentTarget.value)}
                  data={stageOptions}
                />
                <NativeSelect
                  label="Class"
                  value={classId}
                  onChange={(event) => setClassId(event.currentTarget.value)}
                  data={visibleClasses.map((swimmingClass) => ({
                    value: String(swimmingClass.id),
                    label: swimmingClass.name,
                  }))}
                />
              </SimpleGrid>
              <SimpleGrid minColWidth="min(100%, 13rem)" autoFlow="auto-fit" spacing="md">
                <TextInput
                  type="date"
                  label="From date"
                  value={filterStartDate}
                  onChange={(event) => setFilterStartDate(event.currentTarget.value)}
                />
                <TextInput
                  type="date"
                  label="To date"
                  value={filterEndDate}
                  onChange={(event) => setFilterEndDate(event.currentTarget.value)}
                />
                <NativeSelect
                  label="Activity status"
                  value={filterActivityStatus}
                  onChange={(event) =>
                    setFilterActivityStatus(event.currentTarget.value as ActivityFilter)
                  }
                  data={[
                    { value: 'all', label: 'All lessons' },
                    { value: 'with-activities', label: 'With activities' },
                    { value: 'without-activities', label: 'Without activities' },
                  ]}
                />
              </SimpleGrid>
              <Group justify="flex-end">
                <Button type="button" variant="subtle" color="gray" onClick={clearFilters}>
                  Clear filters
                </Button>
                <Button
                  type="button"
                  leftSection={<IconAdjustments size={16} />}
                  onClick={applyFilters}
                >
                  Apply filters
                </Button>
              </Group>
            </Stack>
          </Card>
        )}

        {selectedClass && filteredLessons.length > 0 && (
          <Stack gap="md">
            <Group justify="space-between" align="center">
              <Group gap="sm">
                <Title order={2} fz="xl">
                  {filteredLessons.length} {filteredLessons.length === 1 ? 'lesson' : 'lessons'} ·{' '}
                  {selectedClass.stage?.name ?? selectedClass.name}
                </Title>
              </Group>
              <Group gap="sm">
                <Button.Group>
                  <Button variant="default" leftSection={<IconList size={16} />}>
                    List
                  </Button>
                  <Button variant="subtle" color="gray" leftSection={<IconCalendar size={16} />}>
                    Calendar
                  </Button>
                </Button.Group>
              </Group>
            </Group>

            {groupedLessons(filteredLessons).map(([month, lessons]) => (
              <Card
                className="record-panel"
                key={month}
                withBorder
                shadow="none"
                padding={0}
                radius="md"
              >
                <Group justify="space-between" p="md">
                  <Group gap="sm">
                    <Text size="sm" tt="uppercase" c="dimmed" fw={800} lts="0.14em">
                      {month}
                    </Text>
                  </Group>
                  <Text size="sm" c="dimmed">
                    {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}
                  </Text>
                </Group>
                <Stack gap={0}>
                  {lessons.map((lesson) => {
                    const lessonNumber =
                      selectedClass.lessons.findIndex((item) => item.id === lesson.id) + 1
                    const lessonDuration = lesson.durationMinutes ?? selectedClass.durationMinutes
                    const lessonEnd = endTime(scheduledStart, lessonDuration)
                    // A lesson today or in the past is taught: take attendance,
                    // and its plan can no longer be edited.
                    const isPastOrToday = lesson.date.raw <= todayIso()

                    return (
                      <Box key={lesson.id}>
                        <Group
                          justify="space-between"
                          className="lesson-row"
                          px="md"
                          py="sm"
                          style={{
                            borderTop: '1px solid var(--mantine-color-gray-2)',
                            minHeight: 72,
                          }}
                        >
                          <Text c="gray.4" fw={800} style={{ width: 52, flexShrink: 0 }}>
                            {String(lessonNumber).padStart(2, '0')}
                          </Text>
                          <Box style={{ minWidth: 0, flex: 1 }}>
                            <Text fw={800}>{lessonDateLabel(lesson.date.raw)}</Text>
                            <Text size="sm" c="dimmed">
                              {classLabel(selectedClass)}
                              {lesson.cycle ? ` · ${lesson.cycle}` : ''}
                            </Text>
                          </Box>
                          <Text c="dimmed" style={{ width: 150, flexShrink: 0 }}>
                            {formatClock(scheduledStart)} - {formatClock(lessonEnd)}
                          </Text>
                          <Group gap="sm" wrap="nowrap" style={{ width: 180, flexShrink: 0 }}>
                            {lesson.leadInstructor ? (
                              <Box style={{ minWidth: 0 }}>
                                <Text fw={700} truncate>
                                  {lesson.leadInstructor.label}
                                </Text>
                                {lesson.supportingInstructors.length > 0 && (
                                  <Text size="xs" c="dimmed" truncate>
                                    +{' '}
                                    {lesson.supportingInstructors
                                      .map((instructor) => instructor.label)
                                      .join(', ')}
                                  </Text>
                                )}
                              </Box>
                            ) : (
                              <Text size="sm" c="dimmed">
                                Not assigned
                              </Text>
                            )}
                          </Group>
                          <Group
                            className="lesson-actions"
                            gap="sm"
                            wrap="nowrap"
                            style={{ width: 320, flexShrink: 0 }}
                          >
                            <Box style={{ flex: 1, minWidth: 0 }}>
                              <PlanStatus lesson={lesson} />
                            </Box>
                            {isPastOrToday && (
                              <Guard for="attendance.take">
                                <Button
                                  variant="light"
                                  onClick={() => setAttendanceLessonId(lesson.id)}
                                >
                                  Take attendance
                                </Button>
                              </Guard>
                            )}
                            <Menu position="bottom-end" withinPortal>
                              <Menu.Target>
                                <ActionIcon
                                  variant="subtle"
                                  color="gray"
                                  aria-label={`More actions for ${lesson.date.formatted}`}
                                >
                                  <IconDots size={18} />
                                </ActionIcon>
                              </Menu.Target>
                              <Menu.Dropdown>
                                <Menu.Item
                                  component={Link}
                                  href={`${urlFor('swimming_classes.show', { id: selectedClass.id })}?lessonId=${lesson.id}`}
                                  leftSection={<IconEye size={16} />}
                                >
                                  View lesson
                                </Menu.Item>
                                {!isPastOrToday && canManageSelectedClass && canEditLessons && (
                                  <Menu.Item
                                    leftSection={<IconPencil size={16} />}
                                    onClick={() => setEditingLessonId(lesson.id)}
                                  >
                                    Edit lesson
                                  </Menu.Item>
                                )}
                                {!isPastOrToday &&
                                  canManageSelectedClass &&
                                  canManageActivities &&
                                  lesson.activities.length > 0 && (
                                    <Menu.Item
                                      leftSection={<IconCopy size={16} />}
                                      onClick={() => openCopyActivities(lesson.id)}
                                    >
                                      Copy activities
                                    </Menu.Item>
                                  )}
                                {!isPastOrToday && canManageSelectedClass && canRemoveLessons && (
                                  <>
                                    <Menu.Divider />
                                    <Menu.Item
                                      color="red"
                                      leftSection={<IconTrash size={16} />}
                                      onClick={() => setRemovingLesson(lesson)}
                                    >
                                      Remove lesson
                                    </Menu.Item>
                                  </>
                                )}
                              </Menu.Dropdown>
                            </Menu>
                          </Group>
                        </Group>
                        {copySourceLessonId === lesson.id && (
                          <Form
                            route="class_lessons.copy_activities"
                            routeParams={{ id: lesson.id }}
                            onSuccess={() => {
                              setCopySourceLessonId(null)
                              setCopyTargetLessonIds([])
                            }}
                          >
                            {({ processing }) => (
                              <Card
                                withBorder
                                shadow="none"
                                radius="md"
                                padding={0}
                                mx="md"
                                mb="md"
                                style={{ borderColor: 'var(--mantine-color-blue-2)' }}
                              >
                                {copyTargetLessonIds.map((targetLessonId, index) => (
                                  <input
                                    key={targetLessonId}
                                    type="hidden"
                                    name={`targetLessonIds[${index}]`}
                                    value={targetLessonId}
                                  />
                                ))}
                                <Group
                                  justify="space-between"
                                  align="flex-start"
                                  p="md"
                                  style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}
                                >
                                  <Box>
                                    <Text size="sm" c="blue.7" fw={800} tt="uppercase">
                                      Copy {lesson.activities.length}{' '}
                                      {lesson.activities.length === 1 ? 'activity' : 'activities'}{' '}
                                      into other lessons
                                    </Text>
                                    <Text size="sm" c="dimmed" mt={4}>
                                      From {lessonDateLabel(lesson.date.raw)}. Only empty lessons in
                                      the same stage can be selected.
                                    </Text>
                                  </Box>
                                  {copyTargetLessons.length > 0 && (
                                    <Button
                                      type="button"
                                      variant="subtle"
                                      size="sm"
                                      onClick={toggleAllEmptyCopyTargets}
                                    >
                                      {copyTargetLessonIds.length === copyTargetLessons.length
                                        ? 'Clear selection'
                                        : `Select all empty (${copyTargetLessons.length})`}
                                    </Button>
                                  )}
                                </Group>
                                {copyTargetLessons.length > 0 ? (
                                  <Stack gap={0}>
                                    {copyTargetLessons.map((target) => {
                                      const targetLesson = target.lesson
                                      const checked = copyTargetLessonIds.includes(targetLesson.id)
                                      return (
                                        <Group
                                          key={targetLesson.id}
                                          justify="space-between"
                                          px="md"
                                          py="xs"
                                          style={{
                                            borderBottom: '1px solid var(--mantine-color-gray-2)',
                                            background: checked
                                              ? 'var(--mantine-color-blue-0)'
                                              : undefined,
                                          }}
                                        >
                                          <Checkbox
                                            label={lessonDateLabel(targetLesson.date.raw)}
                                            checked={checked}
                                            onChange={() => toggleCopyTarget(targetLesson.id)}
                                          />
                                          <Text size="sm" c="gray.5">
                                            {target.swimmingClass.id === selectedClass.id
                                              ? 'Empty'
                                              : `${target.swimmingClass.name} · Empty`}
                                          </Text>
                                        </Group>
                                      )
                                    })}
                                  </Stack>
                                ) : (
                                  <Text p="md" size="sm" c="dimmed">
                                    There are no empty lessons available in this stage.
                                  </Text>
                                )}
                                <Group
                                  justify="space-between"
                                  p="md"
                                  style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
                                >
                                  <Text size="sm" c="dimmed">
                                    Pick the lessons to copy into.
                                  </Text>
                                  <Group gap="xs">
                                    <Button
                                      type="button"
                                      variant="default"
                                      onClick={() => {
                                        setCopySourceLessonId(null)
                                        setCopyTargetLessonIds([])
                                      }}
                                    >
                                      Cancel
                                    </Button>
                                    <Button
                                      type="submit"
                                      loading={processing}
                                      disabled={copyTargetLessonIds.length === 0}
                                    >
                                      Copy activities
                                    </Button>
                                  </Group>
                                </Group>
                              </Card>
                            )}
                          </Form>
                        )}
                      </Box>
                    )
                  })}
                </Stack>
              </Card>
            ))}
          </Stack>
        )}

        {selectedClass && filteredLessons.length === 0 && (
          <Card withBorder shadow="none" radius="md">
            <Text fw={700}>
              {selectedClass.lessons.length === 0
                ? 'No lessons scheduled'
                : 'No lessons match these filters'}
            </Text>
            <Text c="dimmed" size="sm">
              {selectedClass.lessons.length === 0
                ? canSchedule
                  ? 'Schedule lessons from its stage on the Programs page.'
                  : 'Lessons scheduled for this class will appear here.'
                : 'Adjust the date range or activity status, then apply the filters again.'}
            </Text>
          </Card>
        )}
      </Stack>
      <EditLessonInstructorsDrawer
        lesson={editingLesson}
        lessonNumber={
          editingLesson
            ? (selectedClass?.lessons.findIndex((lesson) => lesson.id === editingLesson.id) ?? -1) +
              1
            : 0
        }
        className={selectedClass ? classLabel(selectedClass) : ''}
        classAssessmentGoals={selectedClass?.assessmentGoals ?? []}
        classSkills={selectedClass?.skills ?? []}
        classStartTimeFormatted={selectedClass?.startTime?.formatted ?? null}
        opened={Boolean(editingLesson)}
        onClose={() => setEditingLessonId(null)}
        onSaved={(lessonId) => {
          setEditingLessonId(null)
          if (selectedClass) {
            router.visit(
              `${urlFor('swimming_classes.show', { id: selectedClass.id })}?editLessonId=${lessonId}`
            )
          }
        }}
      />
      <AttendanceDrawer
        lessonId={attendanceLessonId}
        opened={Boolean(attendanceLessonId)}
        onClose={() => setAttendanceLessonId(null)}
      />
      <Modal
        opened={removingLesson !== null}
        onClose={() => setRemovingLesson(null)}
        title="Remove lesson"
        centered
      >
        {removingLesson && (
          <Form
            route="class_lessons.destroy"
            routeParams={{ id: removingLesson.id }}
            options={{ preserveScroll: true, preserveState: true }}
            onSuccess={() => setRemovingLesson(null)}
          >
            {({ processing }) => (
              <Stack gap="sm">
                <Text size="sm">
                  Remove the lesson on {removingLesson.date.formatted}? Its planned activities are
                  removed with it.
                </Text>
                <Group justify="flex-end" gap="xs">
                  <Button variant="default" onClick={() => setRemovingLesson(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" color="red" loading={processing}>
                    Remove lesson
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        )}
      </Modal>
    </Container>
  )
}
