import {
  ActionIcon,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Menu,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  IconCalendar,
  IconDots,
  IconListCheck,
  IconPencil,
  IconPrinter,
  IconTarget,
  IconTrash,
} from '@tabler/icons-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { router, usePage } from '@inertiajs/react'
import { Link } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import { type LessonPhaseOption, phaseSections } from '~/utils/lesson_phases'
import { Guard } from '~/utils/permissions'
import EditLessonForm from '~/components/edit_lesson_form'
import EditLessonActivitiesForm from '~/components/edit_lesson_activities_form'
import EditLessonInstructorsDrawer from '~/components/edit_lesson_instructors_drawer'
import AttendanceDrawer from '~/components/attendance_drawer'
import LessonSkillTiles from '~/components/lesson_skill_tiles'
import MetaStrip from '~/components/meta_strip'
import ScheduleLessonsForm from '~/components/schedule_lessons_form'
import ClassRoster from '~/components/classes/class_roster'
import LessonReviewBar from '~/components/classes/lesson_review_bar'
import type { ClassRoster as ClassRosterData } from '~/types'
import { programsHref } from '~/components/programs/programs_href'

type Term = Data.SwimYear['terms'][number]

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

/** The class page's data, loaded by `ClassPageService`. */
export type ClassPage = {
  swimmingClass: Data.SwimmingClass
  activityBank: Data.SchoolActivityCategory[]
  // The organisation's active lesson phases, in order.
  lessonPhases: LessonPhaseOption[]
  // Bank skills named by this class's lessons (a lesson keeps its skills after the
  // curriculum class drops them).
  lessonSkillBank: Data.SwimmingClass['skills']
  // Whether the current user may generate/plan/edit this class's lessons.
  canManageLessons: boolean
  // The cycle's children with their plan usage (members who see enrolments, in the tree).
  roster?: ClassRosterData | null
}

/** A link to this class's own page with a lesson focused or opened for editing. */
export type ClassLessonHref = (query: { lessonId?: number; editLessonId?: number }) => string

type Lesson = Data.SwimmingClass['lessons'][number]
type ClassInstructor = Data.SwimmingClass['instructors'][number]

function instructorBadges(instructors: ClassInstructor[]) {
  if (instructors.length === 0) {
    return 'Not assigned'
  }

  return (
    <Group gap="xs" wrap="wrap">
      {instructors.map((instructor) => (
        <Group key={`${instructor.type}-${instructor.id}`} gap={4} wrap="nowrap">
          {instructor.label}
        </Group>
      ))}
    </Group>
  )
}

/**
 * A lesson's activities by phase, in the organisation's phase order. Lessons planned before
 * phases existed group by activity category, as they always did.
 */
export function lessonActivityGroups(
  lesson: Lesson,
  skills: Data.SwimmingClass['skills'],
  phases: LessonPhaseOption[]
) {
  const activities = lesson.activities.toSorted((a, b) => a.position - b.position)
  const minutesOf = (group: Lesson['activities']) =>
    group.reduce((total, activity) => total + (activity.durationMinutes ?? 0), 0)

  if (activities.some((activity) => activity.lessonPhaseId !== null)) {
    return phaseSections(phases, activities)
      .map((section) => {
        const group = activities.filter((activity) => activity.lessonPhaseId === section.id)
        return {
          name: section.name,
          numbered: section.numbered,
          activities: group,
          minutes: minutesOf(group),
        }
      })
      .filter((group) => group.activities.length > 0)
  }

  const groups = new Map<string, Lesson['activities']>()
  for (const activity of activities) {
    const skill = activity.skillId
      ? skills.find((candidate) => candidate.id === activity.skillId)
      : undefined
    const groupName = activity.categoryName ?? skill?.name ?? 'Other activities'
    groups.set(groupName, [...(groups.get(groupName) ?? []), activity])
  }
  return [...groups.entries()].map(([name, group]) => ({
    name,
    numbered: false,
    activities: group,
    minutes: minutesOf(group),
  }))
}

function lessonPlannedMinutes(lesson: Lesson) {
  return lesson.activities.reduce((total, activity) => total + (activity.durationMinutes ?? 0), 0)
}

function lessonActivityLeaderLabel(value: number | null) {
  if (value === 2) {
    return 'Learner-led'
  }

  if (value === 3) {
    return 'Mixed'
  }

  return value === 1 ? 'Instructor-led' : null
}

/**
 * The skills a lesson assesses: its own `skillIds` resolved against the bank skills the
 * page received, or, when the lesson names none, the class's current curriculum skills.
 */
export function lessonSkills(
  lesson: Lesson,
  classSkills: Data.SwimmingClass['skills'],
  lessonSkillBank: Data.SwimmingClass['skills']
): Data.SwimmingClass['skills'] {
  if (lesson.skillIds.length === 0) {
    return classSkills
  }
  return lesson.skillIds.flatMap((id) => {
    const skill =
      lessonSkillBank.find((candidate) => candidate.id === id) ??
      classSkills.find((candidate) => candidate.id === id)
    return skill ? [skill] : []
  })
}

/** Brings a form into view when it opens, clear of the fixed header. */
function ScrollIntoViewOnOpen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])
  return (
    <div ref={ref} style={{ scrollMarginTop: 76 }}>
      {children}
    </div>
  )
}

/**
 * Print only the lesson whose button was pressed: its card is marked, and the print styles hide
 * the rest of the page (Programs tree, breadcrumbs, other lessons). The document title names the
 * PDF when the member saves it from the print window.
 */
function printLesson(button: HTMLElement, title: string) {
  const card = button.closest('.lesson-print-card')
  if (!card) {
    return
  }
  const previousTitle = document.title
  const cleanUp = () => {
    card.classList.remove('lesson-printing')
    delete document.body.dataset.printLesson
    document.title = previousTitle
    window.removeEventListener('afterprint', cleanUp)
  }
  card.classList.add('lesson-printing')
  document.body.dataset.printLesson = 'true'
  document.title = title
  window.addEventListener('afterprint', cleanUp)
  window.print()
}

/**
 * The printed lesson plan, laid out like the swim school's standard lesson plan document:
 * class details, lesson details, then each phase with its activities' name, purpose and notes.
 * Hidden on screen; printLesson shows it in place of the on-screen card.
 */
export function LessonPlanPrintSheet({
  lesson,
  swimmingClass,
  skills,
  groups,
  timeRange,
}: {
  lesson: Lesson
  swimmingClass: Data.SwimmingClass
  skills: Data.SwimmingClass['skills']
  groups: ReturnType<typeof lessonActivityGroups>
  timeRange: string | null
}) {
  const mins = (value: number) => `${value}${value === 1 ? 'min' : 'mins'}`
  const instructor = lesson.leadInstructor?.label ?? swimmingClass.leadInstructor?.label
  const line = (items: [string, string | null | undefined][]) =>
    items
      .filter((item): item is [string, string] => Boolean(item[1]))
      .map(([label, value]) => (
        <span key={label}>
          <b>{label}:</b> {value}
        </span>
      ))

  return (
    <div className="lesson-plan-sheet">
      <h1>Swim school lesson plan</h1>
      <p className="lesson-plan-sheet-row lesson-plan-sheet-when">
        {line([
          ['Date', lesson.date.formatted],
          ['Time', timeRange],
        ])}
      </p>

      <h2>Class details</h2>
      <p className="lesson-plan-sheet-row">
        {line([
          ['Class', swimmingClass.name],
          ['Main idea', swimmingClass.aim],
          ['Skill focus', skills.map((skill) => skill.name).join(', ')],
        ])}
      </p>

      <h2>Lesson details</h2>
      <p className="lesson-plan-sheet-row">
        {line([
          ['Level', swimmingClass.level?.name],
          ['Stage', swimmingClass.stage?.name],
          ['Lesson code', lessonPlanCode(lesson)],
          ['Lesson duration', lesson.durationMinutes ? mins(lesson.durationMinutes) : null],
        ])}
      </p>
      <p className="lesson-plan-sheet-row">
        {line([
          ['Instructor', instructor],
          ['Location', lesson.location],
        ])}
      </p>
      {formatObjectives(lesson.objectives) && (
        <p>
          <b>Lesson objective:</b> {formatObjectives(lesson.objectives)}
        </p>
      )}
      {lesson.equipment.length > 0 && (
        <p>
          <b>Resource materials:</b> {lesson.equipment.join(', ')}
        </p>
      )}

      <h2>Plan details</h2>
      {groups.length === 0 && <p>No activities planned yet.</p>}
      {groups.map((group, groupIndex) => (
        <section key={group.name} className="lesson-plan-sheet-phase">
          <h3>
            {groupIndex + 1}.0 {group.name}
            {group.minutes > 0 ? ` (${mins(group.minutes)})` : ''}
          </h3>
          {group.activities.map((activity, activityIndex) => (
            <div key={activity.id} className="lesson-plan-sheet-activity">
              {group.numbered && group.activities.length > 1 && (
                <p className="lesson-plan-sheet-set">
                  Set {activityIndex + 1}
                  {activity.durationMinutes ? `: ${mins(activity.durationMinutes)}` : ''}
                </p>
              )}
              <p>
                <b>Activity name:</b> {activity.name}
              </p>
              {activity.description && (
                <p>
                  <b>Purpose:</b> {activity.description}
                </p>
              )}
              {lessonActivityLeaderLabel(activity.ledBy) && (
                <p>
                  <b>Activity band:</b> {lessonActivityLeaderLabel(activity.ledBy)}
                </p>
              )}
              {activity.successCue && (
                <p>
                  <b>Notes:</b> {activity.successCue}
                </p>
              )}
            </div>
          ))}
        </section>
      ))}
      {lesson.notes && (
        <p>
          <b>Lesson notes:</b> {lesson.notes}
        </p>
      )}
    </div>
  )
}

function lessonPlanCode(lesson: Lesson) {
  return `LP-${String(lesson.id).padStart(4, '0')}`
}

/** Turn a lesson's newline-joined goals into "a", "a and b", or "a, b and c". */
function formatObjectives(objectives: string | null): string {
  const goals = (objectives ?? '')
    .split('\n')
    .map((goal) => goal.trim())
    .filter(Boolean)
  if (goals.length === 0) {
    return ''
  }
  if (goals.length === 1) {
    return goals[0]
  }
  return `${goals.slice(0, -1).join(', ')} and ${goals[goals.length - 1]}`
}

function isLessonPlanned(lesson: Lesson) {
  return lesson.activities.length > 0 || Boolean(lesson.objectives)
}

type LessonStatus = { label: string; color: string }

/**
 * A lesson is fully "Planned" only when its activities fill the lesson
 * duration. Some activities but short of the duration is "Partially planned";
 * nothing yet is "Not planned".
 */
function lessonStatus(lesson: Lesson): LessonStatus {
  const plannedMinutes = lessonPlannedMinutes(lesson)
  if (plannedMinutes >= lesson.durationMinutes && lesson.durationMinutes > 0) {
    return { label: 'Planned', color: 'teal.7' }
  }
  if (plannedMinutes > 0) {
    return { label: 'Partially planned', color: 'yellow.7' }
  }
  return { label: 'Not planned', color: 'gray.5' }
}

function formatClock(date: Date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
}

export function lessonTimeRange(
  swimmingClass: Data.SwimmingClass,
  durationMinutes = swimmingClass.durationMinutes,
  startTimeRaw?: string | null
) {
  const raw = startTimeRaw ?? swimmingClass.startTime?.raw
  if (!raw) {
    return null
  }

  const [hour, minute] = raw.split(':').map(Number)
  const start = new Date(2000, 0, 1, hour, minute)
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000)
  return `${formatClock(start)} – ${formatClock(end)}`
}

/**
 * A class's page: its hero (schedule, staff, aim and goals), its lessons and their planning.
 * Used by the standalone class page and by the class selection in the Programs tree.
 * `lessonHref` links back to whichever of the two shows it; `schedule` (the tree) schedules
 * lessons inline instead of linking to the tree.
 */
export default function ClassPageBody({
  swimmingClass,
  activityBank,
  lessonPhases,
  lessonSkillBank,
  canManageLessons,
  roster,
  lessonHref: hrefFor,
  schedule,
  standalone = false,
  linksToTree = true,
}: ClassPage & {
  lessonHref: ClassLessonHref
  // The tree's selected term: Schedule lessons opens its form in place.
  schedule?: { term: Term | null }
  // The page of its own (Lessons back link, class code); the tree has its breadcrumbs.
  standalone?: boolean
  // Whether the program and Level open in the Programs tree for this member (always, in it).
  linksToTree?: boolean
}) {
  const { url, props } = usePage()
  const [drawerLessonId, setDrawerLessonId] = useState<number | null>(null)
  const [attendanceLessonId, setAttendanceLessonId] = useState<number | null>(null)
  const [scheduling, setScheduling] = useState(false)
  const classNode =
    swimmingClass.curriculumClassId !== null
      ? { levelId: swimmingClass.levelId, classId: swimmingClass.curriculumClassId }
      : null
  // Managing lessons requires the edit permission AND being able to manage this
  // class's stage (lead instructor or a manager). Supporting instructors are
  // read-only.
  const canEditLesson =
    ((props.userPermissions as string[] | undefined) ?? []).includes('lesson.edit') &&
    canManageLessons
  const searchParams = new URL(url, 'http://localhost').searchParams
  const requestedLessonId = Number(
    searchParams.get('editLessonId') ?? searchParams.get('lessonId') ?? 0
  )
  // A lesson of another class (say, after switching term in the tree) focuses nothing.
  const focusedLessonId = swimmingClass.lessons.some((lesson) => lesson.id === requestedLessonId)
    ? requestedLessonId
    : 0
  const editLessonId = Number(searchParams.get('editLessonId') ?? 0)
  const editLessonExists = swimmingClass.lessons.some((lesson) => lesson.id === editLessonId)
  const [editingLessonId, setEditingLessonId] = useState<number | null>(() =>
    canEditLesson && editLessonExists ? editLessonId : null
  )
  const [editingActivitiesLessonId, setEditingActivitiesLessonId] = useState<number | null>(() =>
    canManageLessons && !canEditLesson && editLessonExists ? editLessonId : null
  )
  useEffect(() => {
    setEditingLessonId(canEditLesson && editLessonExists ? editLessonId : null)
    setEditingActivitiesLessonId(
      canManageLessons && !canEditLesson && editLessonExists ? editLessonId : null
    )
  }, [canEditLesson, canManageLessons, editLessonExists, editLessonId, url])
  // The class's current skills, from its curriculum class.
  const skillsForLessons = swimmingClass.skills
  const displayedLessons = focusedLessonId
    ? swimmingClass.lessons.filter((lesson) => lesson.id === focusedLessonId)
    : swimmingClass.lessons
  const nextLessons = focusedLessonId
    ? swimmingClass.lessons.filter((lesson) => lesson.id !== focusedLessonId)
    : []
  const nextLessonsToPlan = nextLessons.filter(
    (lesson) => lessonStatus(lesson).label !== 'Planned'
  ).length

  const plannedCount = swimmingClass.lessons.filter(
    (lesson) => lesson.activities.length > 0 || Boolean(lesson.objectives)
  ).length
  const focusedLesson = focusedLessonId
    ? swimmingClass.lessons.find((lesson) => lesson.id === focusedLessonId)
    : undefined
  const leadInstructor = focusedLesson?.leadInstructor ?? swimmingClass.leadInstructor
  const supportingInstructors =
    focusedLesson?.supportingInstructors ?? swimmingClass.supportingInstructors ?? []
  const displayedDurationMinutes = focusedLesson?.durationMinutes ?? swimmingClass.durationMinutes

  return (
    <>
      <Stack gap="lg">
        {standalone && (
          <Anchor className="screen-only" component={Link} route="lessons.index" size="sm">
            ← Lessons
          </Anchor>
        )}

        {!focusedLessonId && (
          <Card padding={0}>
            <Group justify="space-between" align="flex-start" p="lg" wrap="wrap">
              <Group gap="md" align="flex-start">
                <Box
                  bg="aqua.0"
                  c="aqua.8"
                  w={54}
                  h={54}
                  style={{
                    borderRadius: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Text fw={800} fz="md" lh={1}>
                    {(swimmingClass.weekdayName ?? 'TBD').slice(0, 3)}
                  </Text>
                  <Text fz={10} fw={700} tt="uppercase" lh={1} mt={3}>
                    {swimmingClass.startTime?.formatted ?? '—'}
                  </Text>
                </Box>
                <div style={{ flex: '1 1 14rem' }}>
                  <Group gap="xs">
                    <Title order={1} fz="h2">
                      {swimmingClass.name}
                    </Title>
                    {standalone && (
                      <Badge variant="light" color="gray" size="sm">
                        {swimmingClass.code}
                      </Badge>
                    )}
                    {swimmingClass.isCancelled && (
                      <Badge variant="light" color="red" size="sm">
                        Cancelled
                      </Badge>
                    )}
                  </Group>
                  <Text size="sm" c="dimmed" mt={4}>
                    Program:{' '}
                    {swimmingClass.level && linksToTree ? (
                      // The program and Level selections in the Programs tree, this class's term.
                      <>
                        <Anchor
                          component={Link}
                          href={programsHref(
                            { programId: swimmingClass.level.programId },
                            swimmingClass.term?.id ?? null
                          )}
                          size="sm"
                          fw={600}
                        >
                          {swimmingClass.level.programName}
                        </Anchor>{' '}
                        —{' '}
                        <Anchor
                          component={Link}
                          href={programsHref(
                            { levelId: swimmingClass.level.id },
                            swimmingClass.term?.id ?? null
                          )}
                          size="sm"
                          fw={600}
                        >
                          {swimmingClass.level.name}
                        </Anchor>
                      </>
                    ) : swimmingClass.level ? (
                      `${swimmingClass.level.programName} — ${swimmingClass.level.name}`
                    ) : (
                      'Not set'
                    )}{' '}
                    · Weekly class
                  </Text>
                </div>
              </Group>
            </Group>
            <Divider />
            <MetaStrip
              items={[
                {
                  label: 'Day & time',
                  value: swimmingClass.startTime
                    ? `${swimmingClass.weekdayName} · ${swimmingClass.startTime.formatted}`
                    : 'Not scheduled',
                },
                { label: 'Duration', value: `${displayedDurationMinutes} min` },
                { label: 'Skills', value: swimmingClass.skills.length },
                {
                  label: 'Lead instructor',
                  value: instructorBadges(leadInstructor ? [leadInstructor] : []),
                },
                {
                  label: 'Supporting instructors',
                  value: instructorBadges(supportingInstructors),
                },
                { label: 'Location', value: swimmingClass.location ?? 'Not set' },
                { label: 'Stage', value: swimmingClass.stage?.name ?? 'Not set' },
                {
                  label: 'Capacity',
                  value:
                    typeof swimmingClass.level?.capacity === 'number'
                      ? `${swimmingClass.level.capacity} learners`
                      : '—',
                },
                {
                  label: 'Lessons at level this term',
                  value:
                    typeof swimmingClass.levelLessonCount === 'number' &&
                    typeof swimmingClass.lessonAllowance === 'number'
                      ? `${swimmingClass.levelLessonCount} of ${swimmingClass.lessonAllowance}`
                      : plannedCount,
                },
              ]}
            />
            <Box
              mt="md"
              p="sm"
              bg="aqua.0"
              style={{
                border: '1px solid var(--mantine-color-aqua-2)',
                borderRadius: 12,
              }}
            >
              <Stack gap={4}>
                <Group gap="sm" wrap="nowrap">
                  <Text size="xs" fw={800} tt="uppercase" c="aqua.8" lts="0.08em">
                    Class Aim
                  </Text>
                  <Text fw={800} size="sm">
                    {swimmingClass.aim || 'Not specified'}
                  </Text>
                </Group>
                <Text size="sm" c="dimmed">
                  Pre-requisite:{' '}
                  {swimmingClass.prerequisites.length > 0
                    ? swimmingClass.prerequisites
                        .map((prerequisite) => prerequisite.name)
                        .join(', ')
                    : 'No prerequisite'}
                </Text>
                {/* In the tree the class details are always open, skills included. */}
                {!standalone && swimmingClass.skills.length > 0 && (
                  <Text size="sm" c="dimmed">
                    Skills: {swimmingClass.skills.map((skill) => skill.name).join(', ')}
                  </Text>
                )}
                {swimmingClass.assessmentGoals.length > 0 && (
                  <Stack gap={2} mt="xs">
                    <Text size="xs" fw={800} tt="uppercase" c="aqua.8" lts="0.08em">
                      Assessment goals
                    </Text>
                    {swimmingClass.assessmentGoals.map((goal, index) => (
                      <Text key={index} size="sm">
                        • {goal}
                      </Text>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Box>
          </Card>
        )}

        {!focusedLessonId && roster && <ClassRoster roster={roster} />}

        {/* Lessons */}
        {!focusedLessonId && (
          <Group justify="space-between" align="center">
            <Title order={2} fz="lg">
              Lessons
            </Title>
            <Group gap="sm">
              <Text size="sm" c="dimmed">
                {swimmingClass.lessons.length}{' '}
                {swimmingClass.lessons.length === 1 ? 'lesson' : 'lessons'} · {plannedCount} planned
              </Text>
              {canManageLessons && (
                // Managers and stage leads (canManageLessons) with lesson.generate schedule
                // lessons: in place in the tree, else on the class's selection in the tree.
                <Guard for="lesson.generate">
                  {schedule ? (
                    <Button
                      type="button"
                      variant={scheduling ? 'filled' : 'light'}
                      leftSection={<IconCalendar size={16} />}
                      disabled={schedule.term === null}
                      onClick={() => setScheduling((current) => !current)}
                    >
                      Schedule lessons
                    </Button>
                  ) : (
                    <Button
                      component={Link}
                      href={programsHref(classNode ?? {}, swimmingClass.term?.id ?? null)}
                      variant="light"
                      leftSection={<IconCalendar size={16} />}
                    >
                      Schedule lessons
                    </Button>
                  )}
                </Guard>
              )}
            </Group>
          </Group>
        )}

        {scheduling && schedule?.term && classNode && (
          // Keyed by term: switching the tree's term restarts the form on that term's dates.
          <ScheduleLessonsForm
            key={schedule.term.id}
            term={schedule.term}
            levelId={classNode.levelId}
            curriculumClassId={classNode.classId}
            onClose={() => setScheduling(false)}
          />
        )}

        {swimmingClass.lessons.length === 0 && (
          <Card>
            <Text size="sm" c="dimmed">
              No lessons planned yet.
            </Text>
          </Card>
        )}

        {displayedLessons.map((lesson) => {
          const lessonNumber = swimmingClass.lessons.findIndex((item) => item.id === lesson.id) + 1
          const isPlanned = isLessonPlanned(lesson)
          const status = lessonStatus(lesson)
          const plannedMinutes = lessonPlannedMinutes(lesson)
          const timeRange = lessonTimeRange(
            swimmingClass,
            lesson.durationMinutes,
            lesson.startTime?.raw
          )
          const lessonStartFormatted =
            lesson.startTime?.formatted ?? swimmingClass.startTime?.formatted
          // Taught lessons (today or past) can't be edited/removed — take attendance.
          const isPastOrToday = lesson.date.raw <= todayIso()
          // Also the PDF's file name when saved from the print window.
          const lessonPrintTitle = `${lessonPlanCode(lesson)} ${swimmingClass.name} ${lesson.date.raw}`

          return (
            <Card className="lesson-print-card record-panel" key={lesson.id} padding={0}>
              <LessonPlanPrintSheet
                lesson={lesson}
                swimmingClass={swimmingClass}
                skills={lessonSkills(lesson, skillsForLessons, lessonSkillBank)}
                groups={lessonActivityGroups(lesson, skillsForLessons, lessonPhases)}
                timeRange={timeRange}
              />
              <Group className="screen-only" gap="md" p="md" px="lg" align="center">
                <ThemeIcon variant="light" radius="md" size={30}>
                  <Text size="xs" fw={800}>
                    {lessonNumber}
                  </Text>
                </ThemeIcon>
                <div style={{ flex: '1 1 12rem' }}>
                  <Group gap={6} align="baseline">
                    <Text fw={700} size="sm">
                      {lesson.date.formatted}
                    </Text>
                    {lesson.cycle && (
                      <Badge variant="light" color="gray" size="xs">
                        {lesson.cycle}
                      </Badge>
                    )}
                  </Group>
                  <Text size="xs" c="dimmed">
                    {lesson.isMakeup && (
                      <Text span inherit fw={700} c="grape.7">
                        Make-up ·{' '}
                      </Text>
                    )}
                    {lessonStartFormatted ? `${lessonStartFormatted} · ` : ''}
                    {lesson.durationMinutes} min · {plannedMinutes} planned
                    {lesson.location ? ` · ${lesson.location}` : ''}
                    {lesson.coachMembershipId && lesson.leadInstructor
                      ? ` · Coach ${lesson.leadInstructor.label}`
                      : ''}
                  </Text>
                </div>
                <Group gap="xs" ml="auto">
                  {!isPlanned && (
                    <Box ta="right" style={{ flexShrink: 0, marginRight: 8 }}>
                      <Text fw={800} fz={24} c="teal.7" lh={1.05}>
                        #{lessonNumber}
                      </Text>
                      <Text size="sm" c="dimmed">
                        {lesson.durationMinutes} min
                      </Text>
                    </Box>
                  )}
                  <Badge
                    variant="light"
                    color={
                      status.label === 'Planned'
                        ? 'green'
                        : status.label === 'Partially planned'
                          ? 'yellow'
                          : 'gray'
                    }
                    size="sm"
                  >
                    {status.label}
                  </Badge>
                  {/* Only approved plans go out on paper. */}
                  <Tooltip
                    label="Print once the plan is approved"
                    disabled={lesson.plan.status === 'approved'}
                  >
                    <Button
                      type="button"
                      variant="default"
                      leftSection={<IconPrinter size={16} />}
                      // data-disabled, not disabled, so the tooltip still shows on hover.
                      data-disabled={lesson.plan.status !== 'approved' || undefined}
                      aria-disabled={lesson.plan.status !== 'approved'}
                      onClick={(event) => {
                        if (lesson.plan.status === 'approved') {
                          printLesson(event.currentTarget, lessonPrintTitle)
                        }
                      }}
                    >
                      Print
                    </Button>
                  </Tooltip>
                  {isPastOrToday && (
                    <Guard for="attendance.take">
                      <Button variant="light" onClick={() => setAttendanceLessonId(lesson.id)}>
                        Take attendance
                      </Button>
                    </Guard>
                  )}
                  {!isPastOrToday && canManageLessons && (
                    <Guard for="lesson.edit">
                      <Tooltip label="Edit lesson">
                        <ActionIcon
                          variant="subtle"
                          size="sm"
                          aria-label={`Edit lesson ${lesson.date.formatted}`}
                          onClick={() =>
                            setEditingLessonId((current) =>
                              current === lesson.id ? null : lesson.id
                            )
                          }
                        >
                          <IconPencil size={14} />
                        </ActionIcon>
                      </Tooltip>
                    </Guard>
                  )}
                  {!isPastOrToday && canManageLessons && (
                    <Tooltip label="Remove lesson">
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        size="sm"
                        aria-label={`Remove lesson ${lesson.date.formatted}`}
                        onClick={() =>
                          router.delete(urlFor('class_lessons.destroy', { id: lesson.id }), {
                            preserveScroll: true,
                            preserveState: true,
                          })
                        }
                      >
                        <IconTrash size={14} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                  {!isPastOrToday && canManageLessons && !canEditLesson && (
                    <Guard for="lesson.activities.manage">
                      <Tooltip label="Edit activities">
                        <ActionIcon
                          variant="subtle"
                          size="sm"
                          aria-label={`Edit activities for ${lesson.date.formatted}`}
                          onClick={() =>
                            setEditingActivitiesLessonId((current) =>
                              current === lesson.id ? null : lesson.id
                            )
                          }
                        >
                          <IconPencil size={14} />
                        </ActionIcon>
                      </Tooltip>
                    </Guard>
                  )}
                </Group>
              </Group>
              <LessonReviewBar
                lessonId={lesson.id}
                plan={lesson.plan}
                hasActivities={lesson.activities.length > 0}
                canEdit={canManageLessons}
                taught={isPastOrToday}
              />
              <Divider />
              <Stack gap="sm" p="md" pt="sm">
                {!isPlanned && (
                  <Box
                    p="sm"
                    bg="aqua.0"
                    style={{
                      border: '1px solid var(--mantine-color-aqua-2)',
                      borderRadius: 12,
                    }}
                  >
                    <Text size="xs" fw={800} tt="uppercase" c="aqua.8" lts="0.08em">
                      Class aim
                    </Text>
                    <Text fw={800} size="sm" mt={4}>
                      {swimmingClass.aim || 'Not specified'}
                    </Text>
                    {swimmingClass.assessmentGoals.length > 0 && (
                      <Box mt="sm">
                        <Text size="xs" fw={800} tt="uppercase" c="aqua.8" lts="0.08em">
                          Assessment goals
                        </Text>
                        <Stack gap={2} mt={4}>
                          {swimmingClass.assessmentGoals.map((goal, index) => (
                            <Text key={`${goal}-${index}`} size="sm">
                              • {goal}
                            </Text>
                          ))}
                        </Stack>
                      </Box>
                    )}
                  </Box>
                )}
                {isPlanned ? (
                  <Box className="lesson-plan-print-content" p="sm">
                    <Group justify="space-between" align="flex-start" wrap="nowrap">
                      <Box style={{ minWidth: 0 }}>
                        <Text size="xs" fw={800} tt="uppercase" c="dimmed" lts="0.1em">
                          Lesson plan · {lessonPlanCode(lesson)}
                        </Text>
                        <Title order={3} fz={22} mt={4}>
                          {swimmingClass.name}
                        </Title>
                        <Text c="dimmed" size="sm" mt={2}>
                          {lesson.date.formatted}
                          {timeRange ? ` · ${timeRange}` : ''}
                          {lesson.cycle ? ` · ${lesson.cycle}` : ''}
                        </Text>
                      </Box>
                      <Box ta="right" style={{ flexShrink: 0 }}>
                        <Text fw={800} fz={24} c="teal.7" lh={1.05}>
                          #{lessonNumber}
                        </Text>
                        <Text size="sm" c="dimmed">
                          {swimmingClass.durationMinutes} min
                        </Text>
                      </Box>
                    </Group>

                    <Group
                      className="lesson-print-meta-grid"
                      gap={1}
                      bg="gray.2"
                      align="stretch"
                      wrap="nowrap"
                      mt="lg"
                      style={{
                        border: '1px solid var(--mantine-color-gray-2)',
                        borderRadius: 12,
                        overflow: 'hidden',
                      }}
                    >
                      {[
                        { label: 'Stage', value: swimmingClass.stage?.name ?? 'Not set' },
                        { label: 'Level', value: swimmingClass.level?.name ?? 'Not set' },
                        {
                          label: 'Instructor',
                          value: (
                            <Stack gap={2}>
                              <Text size="sm" fw={700}>
                                Lead: {leadInstructor?.label ?? 'Not assigned'}
                              </Text>
                              <Text size="sm" fw={700}>
                                Support:{' '}
                                {supportingInstructors.length > 0
                                  ? supportingInstructors
                                      .map((instructor) => instructor.label)
                                      .join(', ')
                                  : 'None'}
                              </Text>
                            </Stack>
                          ),
                        },
                        {
                          label: 'Capacity',
                          value:
                            typeof swimmingClass.level?.capacity === 'number'
                              ? `${swimmingClass.level.capacity} learners`
                              : '—',
                        },
                      ].map((item) => (
                        <Box
                          key={item.label}
                          bg="white"
                          p="sm"
                          style={{ flex: '1 1 0', minWidth: 0 }}
                        >
                          <Text size="xs" fw={800} tt="uppercase" c="dimmed" lts="0.08em">
                            {item.label}
                          </Text>
                          <Text fw={800} size="sm" mt={4}>
                            {item.value}
                          </Text>
                        </Box>
                      ))}
                    </Group>

                    <Stack
                      mt="md"
                      gap={0}
                      bg="aqua.0"
                      style={{
                        border: '1px solid var(--mantine-color-aqua-2)',
                        borderRadius: 12,
                        overflow: 'hidden',
                      }}
                    >
                      <Group gap="sm" wrap="nowrap" p="sm">
                        <Text size="xs" fw={800} tt="uppercase" c="aqua.8" lts="0.08em">
                          Class Aim
                        </Text>
                        <Text fw={800} size="sm">
                          {swimmingClass.aim || 'Not specified'}
                        </Text>
                      </Group>
                    </Stack>

                    {(() => {
                      const lessonGoals = (lesson.objectives ?? '')
                        .split('\n')
                        .map((goal) => goal.trim())
                        .filter(Boolean)
                      if (lessonGoals.length === 0) {
                        return null
                      }
                      return (
                        <Box
                          mt="md"
                          p="sm"
                          style={{
                            border: '1px solid var(--mantine-color-gray-3)',
                            borderRadius: 12,
                          }}
                        >
                          <Text size="xs" fw={800} tt="uppercase" c="dimmed" lts="0.08em">
                            Assessment goals
                          </Text>
                          <Stack gap={2} mt={4}>
                            {lessonGoals.map((goal, index) => (
                              <Text key={index} size="sm">
                                • {goal}
                              </Text>
                            ))}
                          </Stack>
                        </Box>
                      )
                    })()}

                    {(() => {
                      const lessonSkillsSelected = lessonSkills(
                        lesson,
                        skillsForLessons,
                        lessonSkillBank
                      )
                      if (lessonSkillsSelected.length === 0) {
                        return null
                      }
                      return (
                        <Box
                          mt="lg"
                          pt="lg"
                          style={{ borderTop: '2px solid var(--mantine-color-gray-9)' }}
                        >
                          <Group gap="lg" align="baseline" wrap="wrap">
                            <Text
                              size="xs"
                              fw={800}
                              tt="uppercase"
                              c="dimmed"
                              lts="0.12em"
                              style={{ flexShrink: 0 }}
                            >
                              Skills assessed
                            </Text>
                            <LessonSkillTiles skills={lessonSkillsSelected} />
                          </Group>
                        </Box>
                      )
                    })()}

                    <Text mt="xl" size="xs" fw={800} tt="uppercase" c="dimmed" lts="0.12em">
                      Session plan
                    </Text>
                    <Table
                      className="record-table"
                      mt="xs"
                      striped
                      verticalSpacing="sm"
                      horizontalSpacing="sm"
                    >
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>Phase / Activity</Table.Th>
                          <Table.Th>Teaching Points</Table.Th>
                          <Table.Th>Organisation</Table.Th>
                          <Table.Th>Mins</Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {lessonActivityGroups(lesson, skillsForLessons, lessonPhases).flatMap(
                          (group) =>
                            group.activities.map((activity, activityIndex) => (
                              <Table.Tr key={activity.id}>
                                <Table.Td>
                                  {activityIndex === 0 && (
                                    <Text size="sm" fw={800}>
                                      {group.name}
                                      {group.minutes > 0 ? ` (${group.minutes} mins)` : ''}:
                                    </Text>
                                  )}
                                  {group.numbered && group.activities.length > 1 && (
                                    <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                                      Set {activityIndex + 1}
                                    </Text>
                                  )}
                                  <Text size="sm">{activity.name}</Text>
                                </Table.Td>
                                <Table.Td data-label="Teaching points">
                                  <Text size="sm">
                                    {activity.successCue || activity.description || '—'}
                                  </Text>
                                </Table.Td>
                                <Table.Td data-label="Organisation">
                                  <Text size="sm">
                                    {lessonActivityLeaderLabel(activity.ledBy) ?? 'All together'}
                                  </Text>
                                </Table.Td>
                                <Table.Td data-label="Duration">
                                  <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                                    {activity.durationMinutes
                                      ? `${activity.durationMinutes} ${activity.durationMinutes === 1 ? 'min' : 'mins'}`
                                      : '—'}
                                  </Text>
                                </Table.Td>
                              </Table.Tr>
                            ))
                        )}
                      </Table.Tbody>
                    </Table>

                    <Text ta="right" size="sm" mt="xs">
                      Total time: {plannedMinutes} minutes
                    </Text>
                    {lesson.equipment.length > 0 && (
                      <Box
                        mt="md"
                        pt="sm"
                        style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
                      >
                        <Text size="xs" fw={800} tt="uppercase" c="dimmed" lts="0.08em">
                          Equipment
                        </Text>
                        <Group gap="xs" mt="xs">
                          {lesson.equipment.map((item) => (
                            <Badge key={item} variant="default" color="gray" radius="xl">
                              {item}
                            </Badge>
                          ))}
                        </Group>
                      </Box>
                    )}
                    {lesson.isConcluded && (
                      <Box
                        p="sm"
                        mt="sm"
                        style={{
                          border: '1px solid var(--mantine-color-green-3)',
                          borderRadius: 10,
                        }}
                      >
                        <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.05em">
                          Lesson observation
                        </Text>
                        <Text size="sm" mt={4}>
                          {lesson.observation}
                        </Text>
                      </Box>
                    )}
                  </Box>
                ) : (
                  <Box
                    p="md"
                    style={{
                      border: '1px dashed var(--mantine-color-gray-4)',
                      borderRadius: 10,
                    }}
                  >
                    <div>
                      <Text size="sm" fw={700} c="dimmed">
                        No activities planned yet
                      </Text>
                      <Text size="xs" c="dimmed">
                        Add activities from the {swimmingClass.level?.name ?? 'level'} curriculum to
                        build this lesson.
                      </Text>
                    </div>
                  </Box>
                )}
                {lesson.notes && (
                  <Text size="xs" c="dimmed" fs="italic">
                    {lesson.notes}
                  </Text>
                )}
                {/* The same forms as the header pencils, offered where the plan ends. */}
                {!isPastOrToday &&
                  canManageLessons &&
                  editingLessonId !== lesson.id &&
                  editingActivitiesLessonId !== lesson.id && (
                    <Group className="screen-only" justify="flex-end">
                      <Button
                        leftSection={<IconPencil size={16} />}
                        onClick={() =>
                          canEditLesson
                            ? setEditingLessonId(lesson.id)
                            : setEditingActivitiesLessonId(lesson.id)
                        }
                      >
                        {isPlanned ? 'Edit plan' : 'Plan activities'}
                      </Button>
                    </Group>
                  )}
                {editingLessonId === lesson.id && (
                  <ScrollIntoViewOnOpen>
                    <EditLessonForm
                      lesson={lesson}
                      skills={skillsForLessons}
                      activityBank={activityBank}
                      phases={lessonPhases}
                      durationMinutes={lesson.durationMinutes}
                      onCancel={() => setEditingLessonId(null)}
                    />
                  </ScrollIntoViewOnOpen>
                )}
                {editingActivitiesLessonId === lesson.id && !canEditLesson && (
                  <ScrollIntoViewOnOpen>
                    <EditLessonActivitiesForm
                      lesson={lesson}
                      activityBank={activityBank}
                      phases={lessonPhases}
                      durationMinutes={lesson.durationMinutes}
                      onCancel={() => setEditingActivitiesLessonId(null)}
                    />
                  </ScrollIntoViewOnOpen>
                )}
              </Stack>
            </Card>
          )
        })}

        {focusedLessonId > 0 && nextLessons.length > 0 && (
          <Card className="screen-only" padding={0}>
            <Group justify="flex-start" gap="md" p="lg" pb="sm">
              <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.12em">
                Next lessons
              </Text>
              <Text c="dimmed" size="sm">
                {nextLessons.length} remaining · {nextLessonsToPlan} still to plan
              </Text>
            </Group>
            <Box
              style={{
                height: 360,
                overflowY: 'auto',
                padding: '0 24px 12px',
              }}
            >
              <Stack gap={0}>
                {nextLessons.map((lesson) => {
                  const lessonNumber =
                    swimmingClass.lessons.findIndex((item) => item.id === lesson.id) + 1
                  const status = lessonStatus(lesson)
                  const lessonHref = hrefFor(
                    lesson.objectives ? { lessonId: lesson.id } : { editLessonId: lesson.id }
                  )

                  return (
                    <Group
                      key={lesson.id}
                      gap="md"
                      py="sm"
                      style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
                    >
                      <Text c="gray.5" fw={800} w={40} style={{ flexShrink: 0 }}>
                        #{lessonNumber}
                      </Text>
                      <Text c="dimmed" size="sm" w={190}>
                        {lesson.date.formatted}
                      </Text>
                      {lesson.objectives ? (
                        <Anchor
                          component={Link}
                          href={lessonHref}
                          underline="never"
                          c="blue.7"
                          fw={600}
                          style={{ flex: '1 1 10rem', textDecoration: 'none' }}
                        >
                          {formatObjectives(lesson.objectives)}
                        </Anchor>
                      ) : (
                        <Text c="gray.5" style={{ flex: 1 }}>
                          —
                        </Text>
                      )}
                      <Text c={status.color} size="sm" style={{ flexShrink: 0 }}>
                        {status.label}
                      </Text>
                      {canManageLessons && (
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`More actions for ${lesson.date.formatted}`}
                              style={{ flexShrink: 0 }}
                            >
                              <IconDots size={18} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item
                              leftSection={<IconTarget size={16} />}
                              onClick={() => setDrawerLessonId(lesson.id)}
                            >
                              Update skills and goals
                            </Menu.Item>
                            {/* Opens the lesson with its edit form, activities first. Taught
                                lessons can't be planned. */}
                            {lesson.date.raw > todayIso() && (
                              <Menu.Item
                                leftSection={<IconListCheck size={16} />}
                                onClick={() => router.visit(hrefFor({ editLessonId: lesson.id }))}
                              >
                                Plan activities
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      )}
                    </Group>
                  )
                })}
              </Stack>
            </Box>
          </Card>
        )}
      </Stack>

      <EditLessonInstructorsDrawer
        lesson={swimmingClass.lessons.find((lesson) => lesson.id === drawerLessonId) ?? null}
        lessonNumber={
          drawerLessonId
            ? swimmingClass.lessons.findIndex((lesson) => lesson.id === drawerLessonId) + 1
            : 0
        }
        className={
          [swimmingClass.level?.programName, swimmingClass.level?.name, swimmingClass.stage?.name]
            .filter(Boolean)
            .join(' · ') || swimmingClass.name
        }
        classAssessmentGoals={swimmingClass.assessmentGoals}
        classSkills={swimmingClass.skills}
        lessonSkillBank={lessonSkillBank}
        classStartTimeFormatted={swimmingClass.startTime?.formatted ?? null}
        opened={Boolean(drawerLessonId)}
        onClose={() => setDrawerLessonId(null)}
        onSaved={(lessonId) => {
          setDrawerLessonId(null)
          router.visit(hrefFor({ editLessonId: lessonId }))
        }}
      />
      <AttendanceDrawer
        lessonId={attendanceLessonId}
        opened={Boolean(attendanceLessonId)}
        onClose={() => setAttendanceLessonId(null)}
      />
    </>
  )
}
