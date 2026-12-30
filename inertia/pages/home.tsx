import { Link } from '@adonisjs/inertia/react'
import { router, usePage } from '@inertiajs/react'
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Collapse,
  Container,
  Divider,
  Drawer,
  Group,
  Loader,
  Modal,
  Progress,
  SegmentedControl,
  MultiSelect,
  Select,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { useLocalStorage, useMediaQuery } from '@mantine/hooks'
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconListCheck,
  IconMail,
  IconSearch,
} from '@tabler/icons-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Data } from '@generated/data'
import AttendanceDrawer from '~/components/attendance_drawer'
import {
  LessonPlanPrintSheet,
  lessonActivityGroups,
  lessonSkills,
  lessonTimeRange,
} from '~/components/classes/class_page_body'
import LessonReviewBar from '~/components/classes/lesson_review_bar'
import type { LessonPhaseOption } from '~/utils/lesson_phases'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import { useCan } from '~/utils/permissions'

type Credits = { plan: string | null; allowed: number; used: number; left: number }

type StageLearner = {
  id: number
  name: string
  startedOn: string | null
  streak: number
  credits: Credits
}

/** A learner as a lesson lists them: new when their stage started that lesson's week. */
type RosterLearner = StageLearner & { isNew: boolean }

type CycleWeek = { start: string; number: number; label: string }

type CycleLesson = {
  id: number
  classId: number
  className: string
  levelName: string | null
  stageName: string | null
  stageId: number
  date: string
  weekStart: string
  dayLabel: string
  time: string
  durationMinutes: number
  hasPlan: boolean
  debrief: {
    good: string | null
    bad: string | null
    ugly: string | null
    by: string | null
    at: string
  } | null
  marked: number
  href: string
  instructor: string | null
  instructorIds: number[]
}

type PlanAlert = {
  lessonId: number
  label: string
  when: string
  href: string
  instructor: string | null
  instructorIds: number[]
}

type AbsenceAlert = {
  learnerId: number
  name: string
  stageId: number
  stageName: string | null
  missed: number
  emailedOn: string | null
  hasParentEmail: boolean
  instructorIds: number[]
}

type ReflectionAlert = PlanAlert & { missing: number; of: number }

type ReviewAlert = {
  lessonId: number
  label: string
  when: string
  submittedBy: string | null
  href: string
}

type IncidentAlert = {
  id: number
  kind: string
  learners: { id: number; name: string }[]
  lesson: string
  whatHappened: string
  actionTaken: string | null
  parentInformed: boolean
  reportedBy: string | null
}

const INCIDENT_KINDS = [
  { value: 'injury', label: 'Injury' },
  { value: 'near_miss', label: 'Near miss' },
  { value: 'behaviour', label: 'Behaviour' },
  { value: 'safety', label: 'Safety issue' },
  { value: 'other', label: 'Other' },
]

type CycleDashboard = {
  greeting: string
  ownOnly: boolean
  today: string
  cycle: {
    termId: number
    yearName: string
    termName: string
    dates: string
    week: number
    weeks: number
    status: 'upcoming' | 'running' | 'ended'
  } | null
  week: string | null
  weeks: CycleWeek[]
  instructors: { id: number; label: string }[]
  lessons: CycleLesson[]
  rosters: Record<string, StageLearner[]>
  alerts: {
    reviews: ReviewAlert[]
    plans: PlanAlert[]
    absences: AbsenceAlert[]
    reflections: ReflectionAlert[]
    incidents: IncidentAlert[]
  }
}

type PageProps = InertiaProps<{ dashboard: CycleDashboard }>

/** Which learner the panel shows, and the lesson it was opened from. */
type OpenLearner = { id: number; lessonId: number | null }

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function creditText(credits: Credits) {
  if (credits.allowed === 0) {
    return 'No plan'
  }
  const left =
    credits.used > credits.allowed
      ? `${credits.used - credits.allowed} over`
      : credits.left === 0
        ? 'none left'
        : `${credits.left} left`
  return `${credits.used}/${credits.allowed} · ${left}`
}

function visibleTo(instructorIds: number[], instructor: string | null) {
  return instructor === null || instructorIds.includes(Number(instructor))
}

const eyebrow = { letterSpacing: 1.4 } as const

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text size="xs" fw={800} c="dimmed" tt="uppercase" style={eyebrow}>
      {children}
    </Text>
  )
}

export default function Home({ dashboard }: PageProps) {
  const isWide = useMediaQuery('(min-width: 62em)', undefined, { getInitialValueInEffect: false })
  const [instructor, setInstructor] = useState<string | null>(null)
  const [openLessonId, setOpenLessonId] = useState<number | null>(null)
  const [learner, setLearner] = useState<OpenLearner | null>(null)
  const [followUp, setFollowUp] = useState<AbsenceAlert | null>(null)
  const [attendanceLessonId, setAttendanceLessonId] = useState<number | null>(null)
  const [planLessonId, setPlanLessonId] = useState<number | null>(null)
  const [incidentLessonId, setIncidentLessonId] = useState<number | null>(null)
  const [debriefLessonId, setDebriefLessonId] = useState<number | null>(null)

  const [weekStart, setWeekStart] = useState(dashboard.week)
  const cycleLessons = dashboard.lessons.filter((lesson) =>
    visibleTo(lesson.instructorIds, instructor)
  )
  const lessons = cycleLessons.filter((lesson) => lesson.weekStart === weekStart)
  const alerts = {
    plans: dashboard.alerts.plans.filter((alert) => visibleTo(alert.instructorIds, instructor)),
    absences: dashboard.alerts.absences.filter((alert) =>
      visibleTo(alert.instructorIds, instructor)
    ),
    reflections: dashboard.alerts.reflections.filter((alert) =>
      visibleTo(alert.instructorIds, instructor)
    ),
    incidents: dashboard.alerts.incidents,
    reviews: dashboard.alerts.reviews,
  }
  const rosterOf = (lesson: CycleLesson): RosterLearner[] =>
    (dashboard.rosters[String(lesson.stageId)] ?? []).map((kid) => ({
      ...kid,
      isNew: Boolean(kid.startedOn && kid.startedOn >= lesson.weekStart),
    }))
  const learnerCount = new Set(lessons.flatMap((lesson) => rosterOf(lesson).map((kid) => kid.id)))
    .size
  const newCount = new Set(
    lessons.flatMap((lesson) =>
      rosterOf(lesson)
        .filter((kid) => kid.isNew)
        .map((kid) => kid.id)
    )
  ).size
  const cycle = dashboard.cycle
  const weekIndex = dashboard.weeks.findIndex((item) => item.start === weekStart)
  const week = dashboard.weeks[weekIndex] ?? null
  const thisWeek = dashboard.weeks.find(
    (item) => item.start <= dashboard.today && dashboard.today < nextWeekStart(item.start)
  )
  const isCurrentWeek = week !== null && week.start === thisWeek?.start
  const goToWeek = (index: number) => {
    const target = dashboard.weeks[index]
    if (target) {
      setWeekStart(target.start)
    }
  }

  const lessonProps = {
    rosterOf,
    openLessonId,
    onToggle: (id: number) => setOpenLessonId((current) => (current === id ? null : id)),
    onLearner: (id: number, lessonId: number) => setLearner({ id, lessonId }),
    onAttendance: setAttendanceLessonId,
    onPlan: setPlanLessonId,
    onIncident: setIncidentLessonId,
    onDebrief: setDebriefLessonId,
    today: dashboard.today,
  }

  return (
    <Container size="xl" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-end" gap="sm">
          <Box style={{ minWidth: 0 }}>
            <SectionTitle>Dashboard</SectionTitle>
            <Title order={1} mt={4}>
              {cycle ? (dashboard.ownOnly ? 'Your cycle' : cycle.termName) : dashboard.greeting}
            </Title>
            {cycle && (
              <Text c="dimmed" size="sm" mt={2}>
                {dashboard.ownOnly ? `${cycle.termName} · ` : ''}
                {cycle.yearName} · {cycle.dates}
              </Text>
            )}
          </Box>
          {week && (
            <Group gap={6} wrap="nowrap">
              <Button
                variant="default"
                size="xs"
                px={8}
                disabled={weekIndex <= 0}
                onClick={() => goToWeek(weekIndex - 1)}
                aria-label="Previous week"
              >
                <IconChevronLeft size={16} />
              </Button>
              <Box miw={112} ta="center">
                <Text size="sm" fw={700}>
                  {isCurrentWeek ? 'This week' : week.label}
                </Text>
                <Text size="xs" c="dimmed">
                  Week {week.number} of {dashboard.weeks.length}
                </Text>
              </Box>
              <Button
                variant="default"
                size="xs"
                px={8}
                disabled={weekIndex >= dashboard.weeks.length - 1}
                onClick={() => goToWeek(weekIndex + 1)}
                aria-label="Next week"
              >
                <IconChevronRight size={16} />
              </Button>
            </Group>
          )}
        </Group>

        {!cycle || !week ? (
          <Card withBorder radius="lg" padding="xl">
            <Text fw={700}>No swim cycle set up yet</Text>
            <Text c="dimmed" mt={4}>
              Add a swim year and its cycles in Settings to see lessons and learners here.
            </Text>
          </Card>
        ) : (
          <>
            <ProgressCard
              cycle={cycle}
              lessons={lessons.length}
              learners={learnerCount}
              fresh={newCount}
              weekLabel={isCurrentWeek ? 'this week' : `in week ${week.number}`}
            />
            <AttentionCard
              alerts={alerts}
              ownOnly={dashboard.ownOnly}
              onLearner={(id) => setLearner({ id, lessonId: null })}
              onFollowUp={setFollowUp}
              onPlan={setPlanLessonId}
            />
            {dashboard.ownOnly ? (
              <Text size="sm" c="dimmed">
                Showing your lessons only
              </Text>
            ) : (
              dashboard.instructors.length > 0 && (
                <Select
                  aria-label="Instructor"
                  placeholder="All instructors"
                  data={dashboard.instructors.map((option) => ({
                    value: String(option.id),
                    label: option.label,
                  }))}
                  value={instructor}
                  onChange={setInstructor}
                  clearable
                  maw={{ base: '100%', sm: 280 }}
                />
              )
            )}
            {cycle.status === 'ended' && (
              <Text size="sm" c="dimmed">
                {cycle.termName} has ended. Add the next cycle in Settings to plan its lessons.
              </Text>
            )}
            {isWide ? (
              <WeekScroller
                weeks={dashboard.weeks}
                weekIndex={weekIndex}
                onWeek={goToWeek}
                lessons={cycleLessons}
                {...lessonProps}
              />
            ) : lessons.length === 0 ? (
              <EmptyWeek isCurrent={isCurrentWeek} label={week.label} />
            ) : (
              <TodayFirst lessons={lessons} isCurrentWeek={isCurrentWeek} {...lessonProps} />
            )}
            <Text size="xs" c="dimmed">
              Learners are those whose current stage is the class’s stage. Credits are used /
              allowed across the learner’s plans this swim year; a credit is used when a learner is
              marked present or late. Unused credits carry into the next cycle.
            </Text>
          </>
        )}
      </Stack>

      {cycle && (
        <LearnerDrawer
          open={learner}
          termId={cycle.termId}
          onClose={() => setLearner(null)}
          onFollowUp={setFollowUp}
          absences={dashboard.alerts.absences}
        />
      )}
      {cycle && (
        <FollowUpModal alert={followUp} termId={cycle.termId} onClose={() => setFollowUp(null)} />
      )}
      <LessonPlanDrawer
        lessonId={planLessonId}
        today={dashboard.today}
        href={
          dashboard.lessons.find((lesson) => lesson.id === planLessonId)?.href ??
          dashboard.alerts.reviews.find((alert) => alert.lessonId === planLessonId)?.href ??
          null
        }
        onClose={() => setPlanLessonId(null)}
      />
      <IncidentModal
        lesson={dashboard.lessons.find((lesson) => lesson.id === incidentLessonId) ?? null}
        roster={
          dashboard.rosters[
            String(dashboard.lessons.find((lesson) => lesson.id === incidentLessonId)?.stageId)
          ] ?? []
        }
        onClose={() => setIncidentLessonId(null)}
      />
      <DebriefModal
        lesson={dashboard.lessons.find((lesson) => lesson.id === debriefLessonId) ?? null}
        onClose={() => setDebriefLessonId(null)}
      />
      <AttendanceDrawer
        lessonId={attendanceLessonId}
        opened={attendanceLessonId !== null}
        onClose={() => setAttendanceLessonId(null)}
      />
    </Container>
  )
}

function ProgressCard({
  cycle,
  lessons,
  learners,
  fresh,
  weekLabel,
}: {
  weekLabel: string
  cycle: NonNullable<CycleDashboard['cycle']>
  lessons: number
  learners: number
  fresh: number
}) {
  const percent = Math.round((cycle.week / cycle.weeks) * 100)
  const left = cycle.weeks - cycle.week
  return (
    <Card withBorder radius="lg" padding="lg">
      <Group justify="space-between" gap="xs">
        <Text fw={800}>
          {cycle.status === 'upcoming'
            ? `Starts soon · ${plural(cycle.weeks, 'week')}`
            : `Week ${cycle.week} of ${cycle.weeks}`}
        </Text>
        <Text size="sm" c="dimmed">
          {cycle.status === 'ended'
            ? 'Cycle ended'
            : cycle.status === 'upcoming'
              ? 'Not started'
              : left === 0
                ? 'Last week'
                : `${plural(left, 'week')} left`}
        </Text>
      </Group>
      <Progress value={cycle.status === 'upcoming' ? 0 : percent} mt="sm" radius="xl" size="md" />
      <Group gap="lg" mt="md" style={{ rowGap: 4 }}>
        <Text size="sm">
          <b>{lessons}</b> {lessons === 1 ? 'lesson' : 'lessons'} {weekLabel}
        </Text>
        <Text size="sm">
          <b>{learners}</b> {learners === 1 ? 'learner' : 'learners'}
        </Text>
        {fresh > 0 && (
          <Text size="sm">
            <b>{fresh}</b> new {weekLabel}
          </Text>
        )}
      </Group>
    </Card>
  )
}

function AlertGroup<T>({
  title,
  items,
  render,
}: {
  title: string
  items: T[]
  render: (item: T) => React.ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  if (items.length === 0) {
    return null
  }
  const shown = expanded ? items : items.slice(0, 2)
  return (
    <Box>
      <Text size="sm" fw={700} c="dimmed" mb={6}>
        {title} · {items.length}
      </Text>
      <Stack gap={6}>{shown.map(render)}</Stack>
      {items.length > 2 && (
        <Anchor component="button" size="sm" fw={700} mt={6} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show fewer' : `Show ${items.length - 2} more`}
        </Anchor>
      )}
    </Box>
  )
}

function AlertRow({
  tone,
  children,
  action,
}: {
  tone: 'yellow' | 'red'
  children: React.ReactNode
  action: React.ReactNode
}) {
  return (
    <Group
      wrap="wrap"
      gap="sm"
      p="sm"
      style={{
        borderRadius: 10,
        background: `var(--mantine-color-${tone}-0)`,
        border: `1px solid var(--mantine-color-${tone}-2)`,
      }}
    >
      <Group wrap="nowrap" gap="sm" align="flex-start" style={{ flex: '1 1 16rem', minWidth: 0 }}>
        <ThemeIcon color={tone} variant="light" radius="xl" size="sm" style={{ flexShrink: 0 }}>
          <IconAlertTriangle size={14} />
        </ThemeIcon>
        <Text size="sm" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {children}
        </Text>
      </Group>
      {action}
    </Group>
  )
}

function AttentionCard({
  alerts,
  ownOnly,
  onLearner,
  onFollowUp,
  onPlan,
}: {
  alerts: CycleDashboard['alerts']
  ownOnly: boolean
  onLearner: (id: number) => void
  onFollowUp: (alert: AbsenceAlert) => void
  onPlan: (lessonId: number) => void
}) {
  const canFollowUp = useCan('parent.follow_up')
  const [open, setOpen] = useLocalStorage({ key: 'scm-attention-open', defaultValue: true })
  const total =
    alerts.reviews.length +
    alerts.plans.length +
    alerts.absences.length +
    alerts.reflections.length +
    alerts.incidents.length
  const [reviewing, setReviewing] = useState<number | null>(null)
  const summary = [
    alerts.incidents.length && plural(alerts.incidents.length, 'incident'),
    alerts.reviews.length && `${plural(alerts.reviews.length, 'plan')} to review`,
    alerts.plans.length && plural(alerts.plans.length, 'missing plan'),
    alerts.absences.length && plural(alerts.absences.length, 'absence streak'),
    alerts.reflections.length && plural(alerts.reflections.length, 'missing reflection'),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Card withBorder radius="lg" padding="lg" component="section" aria-label="Needs your attention">
      <UnstyledButton
        w="100%"
        onClick={() => setOpen(!open)}
        aria-expanded={total > 0 && open}
        disabled={total === 0}
      >
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <SectionTitle>Needs your attention</SectionTitle>
          {total > 0 && (
            <Group gap="xs" wrap="nowrap">
              <Badge color="yellow" variant="light">
                {total}
              </Badge>
              <IconChevronDown
                size={18}
                color="var(--mantine-color-gray-6)"
                style={{
                  transform: open ? 'rotate(180deg)' : undefined,
                  transition: 'transform 150ms',
                }}
              />
            </Group>
          )}
        </Group>
        {total > 0 && !open && (
          <Text size="sm" c="dimmed" mt={6} ta="left">
            {summary}
          </Text>
        )}
      </UnstyledButton>
      {total === 0 ? (
        <Group gap="sm" mt="sm">
          <ThemeIcon color="teal" variant="light" radius="xl">
            <IconListCheck size={18} />
          </ThemeIcon>
          <Text c="dimmed">Nothing needs you right now.</Text>
        </Group>
      ) : (
        <Collapse expanded={open}>
          <Stack gap="md" pt="md">
            <AlertGroup
              title="Incidents to review"
              items={alerts.incidents}
              render={(alert) => (
                <AlertRow
                  key={alert.id}
                  tone="red"
                  action={
                    <Group gap="xs">
                      <Button
                        size="xs"
                        variant="default"
                        loading={reviewing === alert.id}
                        onClick={() =>
                          post(
                            urlFor('incident_reports.review', { id: alert.id }),
                            {},
                            () => {},
                            (busy) => setReviewing(busy ? alert.id : null)
                          )
                        }
                      >
                        Mark reviewed
                      </Button>
                    </Group>
                  }
                >
                  <b>{alert.kind}</b> · {alert.lesson}
                  {alert.learners.length > 0 && (
                    <Text span display="block" mt={4}>
                      Involved:{' '}
                      {alert.learners.map((learner, index) => (
                        <span key={learner.id}>
                          {index > 0 && ', '}
                          <Anchor component="button" inherit onClick={() => onLearner(learner.id)}>
                            {learner.name}
                          </Anchor>
                        </span>
                      ))}
                    </Text>
                  )}
                  <Text span display="block" mt={4} style={{ whiteSpace: 'pre-wrap' }}>
                    {alert.whatHappened}
                  </Text>
                  {alert.actionTaken && (
                    <Text span display="block" mt={4} c="dimmed">
                      Action taken: {alert.actionTaken}
                    </Text>
                  )}
                  <Text span display="block" mt={4} size="xs" c="dimmed">
                    {alert.parentInformed ? 'Parent informed' : 'Parent not informed yet'}
                    {alert.reportedBy ? ` · Reported by ${alert.reportedBy}` : ''}
                  </Text>
                </AlertRow>
              )}
            />
            <AlertGroup
              title="Lesson plans to review"
              items={alerts.reviews}
              render={(alert) => (
                <AlertRow
                  key={alert.lessonId}
                  tone="yellow"
                  action={
                    <Button size="xs" variant="default" onClick={() => onPlan(alert.lessonId)}>
                      Review plan
                    </Button>
                  }
                >
                  <b>
                    {alert.when} · {alert.label}
                  </b>
                  {alert.submittedBy ? ` · submitted by ${alert.submittedBy}` : ''}
                </AlertRow>
              )}
            />
            <AlertGroup
              title="Lesson plans missing (next 3 days)"
              items={alerts.plans}
              render={(alert) => (
                <AlertRow
                  key={alert.lessonId}
                  tone="yellow"
                  action={
                    <Button component={Link} href={alert.href} size="xs" variant="default">
                      Plan lesson
                    </Button>
                  }
                >
                  <b>
                    {alert.when} · {alert.label}
                  </b>{' '}
                  has no lesson plan yet
                  {!ownOnly && alert.instructor ? ` · ${alert.instructor}` : ''}
                </AlertRow>
              )}
            />
            <AlertGroup
              title="Missed 3 or more lessons in a row"
              items={alerts.absences}
              render={(alert) => {
                const mayEmail = canFollowUp && !alert.emailedOn && alert.hasParentEmail
                return (
                  <AlertRow
                    key={alert.learnerId}
                    tone={alert.emailedOn ? 'yellow' : 'red'}
                    action={
                      <Button
                        size="xs"
                        variant="default"
                        onClick={() => (mayEmail ? onFollowUp(alert) : onLearner(alert.learnerId))}
                      >
                        {mayEmail ? 'Follow up with parent' : 'Open learner'}
                      </Button>
                    }
                  >
                    <b>{alert.name}</b> has missed {alert.missed} lessons in a row
                    {alert.stageName ? ` · ${alert.stageName}` : ''}
                    {alert.emailedOn ? (
                      <Text span c="teal.8" fw={600}>
                        {' '}
                        · Parent emailed {alert.emailedOn}
                      </Text>
                    ) : (
                      canFollowUp &&
                      !alert.hasParentEmail && (
                        <Text span c="dimmed">
                          {' '}
                          · no parent email on the sign-up
                        </Text>
                      )
                    )}
                  </AlertRow>
                )
              }}
            />
            <AlertGroup
              title="Reflections not written"
              items={alerts.reflections}
              render={(alert) => (
                <AlertRow
                  key={alert.lessonId}
                  tone="yellow"
                  action={
                    <Button component={Link} href={alert.href} size="xs" variant="default">
                      View lesson
                    </Button>
                  }
                >
                  {ownOnly ? (
                    <>
                      You haven’t written reflections for{' '}
                      <b>
                        {alert.when} · {alert.label}
                      </b>
                    </>
                  ) : (
                    <>
                      <b>{alert.instructor ?? 'No instructor'}</b> hasn’t written reflections for{' '}
                      {alert.when} · {alert.label}
                    </>
                  )}{' '}
                  · {alert.missing} of {alert.of} learners
                </AlertRow>
              )}
            />
          </Stack>
        </Collapse>
      )}
    </Card>
  )
}

type LessonListProps = {
  lessons: CycleLesson[]
  rosterOf: (lesson: CycleLesson) => RosterLearner[]
  openLessonId: number | null
  onToggle: (id: number) => void
  onLearner: (id: number, lessonId: number) => void
  onAttendance: (lessonId: number) => void
  onPlan: (lessonId: number) => void
  onIncident: (lessonId: number) => void
  onDebrief: (lessonId: number) => void
  today: string
}

function countLabel(roster: RosterLearner[]) {
  const fresh = roster.filter((kid) => kid.isNew).length
  return `${plural(roster.length, 'learner')}${fresh ? ` · ${fresh} new` : ''}`
}

function LessonActions({
  lesson,
  today,
  onAttendance,
  onPlan,
  onIncident,
  onDebrief,
}: {
  lesson: CycleLesson
  today: string
  onAttendance: (lessonId: number) => void
  onPlan: (lessonId: number) => void
  onIncident: (lessonId: number) => void
  onDebrief: (lessonId: number) => void
}) {
  const canAttend = useCan('attendance.take')
  const canReport = useCan('incident.report')
  const canDebrief = useCan('lesson.debrief')
  return (
    <Group gap="xs">
      {canAttend && lesson.date <= today && (
        <Button
          size="xs"
          variant={lesson.marked > 0 ? 'light' : 'filled'}
          color={lesson.marked > 0 ? 'teal' : undefined}
          onClick={() => onAttendance(lesson.id)}
        >
          {lesson.marked > 0 ? 'Attendance taken ✓' : 'Take attendance'}
        </Button>
      )}
      {lesson.hasPlan ? (
        <Button size="xs" variant="default" onClick={() => onPlan(lesson.id)}>
          Lesson plan
        </Button>
      ) : (
        // Taught lessons can't be planned any more.
        lesson.date > today && (
          <Button component={Link} href={lesson.href} size="xs" variant="default">
            Plan lesson
          </Button>
        )
      )}
      {lesson.date <= today && (canDebrief || lesson.debrief) && (
        <Button
          size="xs"
          variant={lesson.debrief ? 'light' : 'default'}
          color={lesson.debrief ? 'teal' : undefined}
          onClick={() => onDebrief(lesson.id)}
        >
          {lesson.debrief ? 'How it went ✓' : 'How did it go?'}
        </Button>
      )}
      {canReport && lesson.date <= today && (
        <Button size="xs" variant="subtle" color="red" onClick={() => onIncident(lesson.id)}>
          Report incident
        </Button>
      )}
    </Group>
  )
}

function Roster({
  lesson,
  roster,
  onLearner,
}: {
  lesson: CycleLesson
  roster: RosterLearner[]
  onLearner: (id: number, lessonId: number) => void
}) {
  const [query, setQuery] = useState('')
  const numbered = roster.map((kid, index) => ({ ...kid, number: index + 1 }))
  const shown = numbered.filter((kid) =>
    kid.name.toLowerCase().includes(query.trim().toLowerCase())
  )
  if (roster.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No learners are in this stage yet.
      </Text>
    )
  }
  return (
    <Stack gap="xs">
      {roster.length > 8 && (
        <TextInput
          size="sm"
          leftSection={<IconSearch size={14} />}
          placeholder={`Search ${roster.length} learners`}
          aria-label="Search learners"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      )}
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing={0} verticalSpacing={0}>
        {shown.map((kid) => (
          <UnstyledButton
            key={kid.id}
            onClick={() => onLearner(kid.id, lesson.id)}
            py={6}
            px={4}
            style={{ borderBottom: '1px solid var(--mantine-color-gray-1)' }}
          >
            <Group gap="xs" wrap="nowrap">
              <Text size="xs" c="dimmed" w={22} ta="right" style={{ flexShrink: 0 }}>
                {kid.number}
              </Text>
              <Text size="sm" fw={600} c="blue.8" style={{ flex: 1, minWidth: 0 }} truncate>
                {kid.name}
              </Text>
              {kid.isNew && (
                <Badge size="xs" variant="light">
                  new
                </Badge>
              )}
              <Text size="xs" c="dimmed" style={{ flexShrink: 0 }} title={kid.credits.plan ?? ''}>
                {creditText(kid.credits)}
              </Text>
            </Group>
          </UnstyledButton>
        ))}
      </SimpleGrid>
      {shown.length === 0 && (
        <Text size="sm" c="dimmed">
          No learner matches “{query}”.
        </Text>
      )}
    </Stack>
  )
}

function LessonPanel({
  lesson,
  props,
}: {
  lesson: CycleLesson
  props: Omit<LessonListProps, 'lessons'>
}) {
  return (
    <Stack gap="sm">
      <LessonActions
        lesson={lesson}
        today={props.today}
        onAttendance={props.onAttendance}
        onPlan={props.onPlan}
        onIncident={props.onIncident}
        onDebrief={props.onDebrief}
      />
      <Roster lesson={lesson} roster={props.rosterOf(lesson)} onLearner={props.onLearner} />
    </Stack>
  )
}

function lessonSubtitle(lesson: CycleLesson) {
  return [lesson.levelName, lesson.stageName, lesson.instructor ?? 'No instructor']
    .filter(Boolean)
    .join(' · ')
}

function TodayFirst({
  lessons,
  isCurrentWeek,
  ...props
}: LessonListProps & { isCurrentWeek: boolean }) {
  const days = [...new Set(lessons.map((lesson) => lesson.date))]
  const focusDay = isCurrentWeek ? (days.find((date) => date >= props.today) ?? days[0]) : days[0]
  const first = lessons.filter((lesson) => lesson.date === focusDay)
  const rest = lessons.filter((lesson) => lesson.date !== focusDay)
  return (
    <Stack gap="sm">
      <SectionTitle>
        {focusDay === props.today ? `Today · ${first[0].dayLabel}` : first[0].dayLabel}
      </SectionTitle>
      {first.map((lesson) => {
        const open = props.openLessonId === lesson.id
        const roster = props.rosterOf(lesson)
        return (
          <Card key={lesson.id} withBorder radius="lg" padding="md">
            <Text fw={800}>
              {lesson.time} · {lesson.className}
            </Text>
            <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {lessonSubtitle(lesson)}
            </Text>
            <Group gap="xs" mt="sm" justify="space-between">
              <Button
                size="xs"
                variant="light"
                onClick={() => props.onToggle(lesson.id)}
                aria-expanded={open}
              >
                {open ? 'Hide learners' : countLabel(roster)}
              </Button>
              {lesson.date <= props.today && (
                <Text size="xs" c={lesson.marked > 0 ? 'teal.8' : 'dimmed'}>
                  {lesson.marked > 0
                    ? `Attendance taken · ${lesson.marked} marked`
                    : 'Attendance not taken yet'}
                </Text>
              )}
            </Group>
            <Box mt="sm">
              {open ? (
                <LessonPanel lesson={lesson} props={props} />
              ) : (
                <LessonActions
                  lesson={lesson}
                  today={props.today}
                  onAttendance={props.onAttendance}
                  onPlan={props.onPlan}
                  onIncident={props.onIncident}
                  onDebrief={props.onDebrief}
                />
              )}
            </Box>
          </Card>
        )
      })}
      {rest.length > 0 && (
        <>
          <SectionTitle>Rest of the week</SectionTitle>
          <Card withBorder radius="lg" padding={0}>
            {rest.map((lesson, index) => {
              const open = props.openLessonId === lesson.id
              return (
                <Box key={lesson.id}>
                  {index > 0 && <Divider />}
                  <UnstyledButton
                    w="100%"
                    p="md"
                    onClick={() => props.onToggle(lesson.id)}
                    aria-expanded={open}
                  >
                    <Group wrap="nowrap" gap="sm" align="flex-start">
                      <Box w={84} style={{ flexShrink: 0 }}>
                        <Text size="sm" fw={800}>
                          {lesson.dayLabel.split(' ').slice(0, 2).join(' ')}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {lesson.time}
                        </Text>
                      </Box>
                      <Box style={{ flex: 1, minWidth: 0 }}>
                        <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
                          {lesson.className}
                        </Text>
                        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                          {lessonSubtitle(lesson)} · {countLabel(props.rosterOf(lesson))}
                        </Text>
                      </Box>
                      {!lesson.hasPlan && (
                        <Badge color="yellow" variant="light" size="sm" style={{ flexShrink: 0 }}>
                          No plan
                        </Badge>
                      )}
                    </Group>
                  </UnstyledButton>
                  {open && (
                    <Box px="md" pb="md">
                      <LessonPanel lesson={lesson} props={props} />
                    </Box>
                  )}
                </Box>
              )
            })}
          </Card>
        </>
      )}
    </Stack>
  )
}

function nextWeekStart(start: string) {
  const date = new Date(`${start}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 7)
  return date.toISOString().slice(0, 10)
}

function EmptyWeek({ isCurrent, label }: { isCurrent: boolean; label: string }) {
  return (
    <Card withBorder radius="lg" padding="xl">
      <Text fw={700}>No lessons {isCurrent ? 'this week' : `for ${label}`}</Text>
      <Text c="dimmed" mt={4}>
        Scroll or use the arrows to look at other weeks of the cycle.
      </Text>
    </Card>
  )
}

/**
 * The cycle's weeks side by side: scroll (or swipe on a trackpad) between them, or jump with the
 * header arrows. Each week shows only the days that have lessons.
 */
function WeekScroller({
  weeks,
  weekIndex,
  onWeek,
  lessons: allLessons,
  ...props
}: LessonListProps & {
  weeks: CycleWeek[]
  weekIndex: number
  onWeek: (index: number) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  // Follow the header arrows; the first jump is instant so the page opens on the right week.
  const jumped = useRef(false)
  useEffect(() => {
    const element = scroller.current
    if (!element || weekIndex < 0) {
      return
    }
    const target = weekIndex * element.clientWidth
    if (Math.abs(element.scrollLeft - target) > 4) {
      element.scrollTo({ left: target, behavior: jumped.current ? 'smooth' : 'instant' })
    }
    jumped.current = true
  }, [weekIndex])
  const onScroll = () => {
    const element = scroller.current
    if (!element) {
      return
    }
    const index = Math.round(element.scrollLeft / element.clientWidth)
    if (index !== weekIndex && Math.abs(element.scrollLeft - index * element.clientWidth) < 4) {
      onWeek(index)
    }
  }
  const selected =
    allLessons.find(
      (lesson) => lesson.id === props.openLessonId && lesson.weekStart === weeks[weekIndex]?.start
    ) ?? null

  return (
    <Stack gap="md">
      <Box
        ref={scroller}
        onScroll={onScroll}
        aria-label="Weeks of the cycle"
        style={{
          display: 'flex',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          scrollbarWidth: 'thin',
          paddingBottom: 8,
        }}
      >
        {weeks.map((week) => {
          const lessons = allLessons.filter((lesson) => lesson.weekStart === week.start)
          const days = [...new Set(lessons.map((lesson) => lesson.date))]
          return (
            <Box
              key={week.start}
              style={{ flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start', paddingRight: 2 }}
            >
              {lessons.length === 0 ? (
                <EmptyWeek
                  isCurrent={week.start <= props.today && props.today < nextWeekStart(week.start)}
                  label={week.label}
                />
              ) : (
                <Box
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${Math.max(days.length, 3)}, minmax(0, 1fr))`,
                    gap: 12,
                  }}
                >
                  {days.map((date) => {
                    const dayLessons = lessons.filter((lesson) => lesson.date === date)
                    const isToday = date === props.today
                    return (
                      <Stack key={date} gap={8}>
                        <Text size="sm" fw={800} c={isToday ? 'blue.8' : 'dimmed'}>
                          {dayLessons[0].dayLabel}
                          {isToday ? ' · Today' : ''}
                        </Text>
                        {dayLessons.map((lesson) => {
                          const open = props.openLessonId === lesson.id
                          return (
                            <UnstyledButton
                              key={lesson.id}
                              onClick={() => props.onToggle(lesson.id)}
                              aria-expanded={open}
                              p="sm"
                              h={136}
                              title={`${lesson.className} · ${lessonSubtitle(lesson)}`}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                borderRadius: 12,
                                border: `1px solid var(--mantine-color-${open ? 'blue-5' : 'gray-3'})`,
                                background: open ? 'var(--mantine-color-blue-0)' : 'white',
                              }}
                            >
                              <Text size="sm" fw={800}>
                                {lesson.time}
                              </Text>
                              <Text size="sm" fw={700} lineClamp={2}>
                                {lesson.className}
                              </Text>
                              <Text size="xs" c="dimmed" lineClamp={1}>
                                {lesson.stageName ?? lesson.levelName} ·{' '}
                                {lesson.instructor ?? 'No instructor'}
                              </Text>
                              <Group gap={6} mt="auto" pt={6} wrap="nowrap">
                                <Text size="xs" fw={600}>
                                  {countLabel(props.rosterOf(lesson))}
                                </Text>
                                {!lesson.hasPlan && (
                                  <Badge color="yellow" variant="light" size="xs">
                                    No plan
                                  </Badge>
                                )}
                              </Group>
                            </UnstyledButton>
                          )
                        })}
                      </Stack>
                    )
                  })}
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
      {selected ? (
        <Card withBorder radius="lg" padding="lg">
          <Group justify="space-between" mb="sm" gap="xs">
            <Box style={{ minWidth: 0 }}>
              <Text fw={800}>
                {selected.className} · {selected.dayLabel} · {selected.time}
              </Text>
              <Text size="sm" c="dimmed">
                {lessonSubtitle(selected)}
              </Text>
            </Box>
          </Group>
          <LessonPanel lesson={selected} props={props} />
        </Card>
      ) : (
        <Text size="sm" c="dimmed">
          Pick a lesson to see its learners.
        </Text>
      )}
    </Stack>
  )
}

type Mark = 'present' | 'late' | 'absent' | null

type LearnerData = {
  learner: {
    id: number
    name: string
    firstName: string
    parentName: string | null
    parentEmail: string | null
  }
  stage: { id: number; name: string; levelName: string | null } | null
  term: { id: number; name: string }
  credits: Credits
  attendance: {
    lessonId: number
    dateLabel: string
    className: string
    isMakeup: boolean
    status: Mark
  }[]
  reflectLesson: { id: number; dateLabel: string; className: string } | null
  reflections: {
    lessonId: number
    dateLabel: string
    className: string
    strongPoints: string | null
    weakPoints: string | null
    nextFocus: string | null
    author: string | null
  }[]
  comment: { body: string; author: string | null; updatedOn: string | null } | null
  assessment: {
    skills: { id: number; name: string; passCriteria: string | null }[]
    scores: Record<string, number>
    total: number | null
    maxTotal: number
    passMark: number
    submittedOn: string | null
    submittedBy: string | null
    decision: 'advance' | 'repeat' | null
    confirmedOn: string | null
    nextStage: { id: number; name: string } | null
  }
  placements: {
    from: string
    to: string | null
    decision: string | null
    confirmedOn: string | null
    confirmedBy: string | null
  }[]
  streak: { missed: number; lastAbsentLessonId: number } | null
  followUps: {
    sentOn: string | null
    missed: number
    sentBy: string | null
    forCurrentStreak: boolean
  }[]
  incidents: {
    id: number
    kind: string
    lesson: string
    whatHappened: string
    actionTaken: string | null
    parentInformed: boolean
    reportedBy: string | null
    reviewed: boolean
  }[]
}

function useLearnerData(id: number | null, termId: number, lessonId: number | null) {
  const [data, setData] = useState<LearnerData | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!id) {
      return
    }
    let cancelled = false
    const query = new URLSearchParams({ termId: String(termId) })
    if (lessonId) {
      query.set('lessonId', String(lessonId))
    }
    fetch(`${urlFor('learner_progress.show', { id })}?${query}`, {
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: LearnerData | null) => {
        if (!cancelled) {
          setData(json)
        }
      })
    return () => {
      cancelled = true
    }
  }, [id, termId, lessonId, version])
  return {
    data: data && data.learner.id === id ? data : null,
    reload: () => setVersion((v) => v + 1),
  }
}

function post(
  url: string,
  payload: Record<string, unknown>,
  onDone: () => void,
  setBusy: (busy: boolean) => void
) {
  setBusy(true)
  router.post(url, payload as never, {
    preserveScroll: true,
    preserveState: true,
    onSuccess: onDone,
    onFinish: () => setBusy(false),
  })
}

const MARK_STYLE: Record<string, { label: string; color: string }> = {
  present: { label: 'P', color: 'teal' },
  late: { label: 'L', color: 'yellow' },
  absent: { label: 'A', color: 'red' },
}

function LearnerDrawer({
  open,
  termId,
  onClose,
  onFollowUp,
  absences,
}: {
  open: OpenLearner | null
  termId: number
  onClose: () => void
  onFollowUp: (alert: AbsenceAlert) => void
  absences: AbsenceAlert[]
}) {
  const isPhone = useMediaQuery('(max-width: 36em)')
  const { data, reload } = useLearnerData(open?.id ?? null, termId, open?.lessonId ?? null)
  const isStaff = useCan([
    'learner.reflect',
    'learner.comment',
    'learner.assess',
    'learner.place',
    'lesson.activities.manage',
  ])
  const [tab, setTab] = useState<string | null>('reflection')
  const activeTab = isStaff ? tab : 'credits'

  return (
    <Drawer
      opened={open !== null}
      onClose={() => {
        setTab('reflection')
        onClose()
      }}
      position="right"
      size={isPhone ? '100%' : 560}
      title={
        data ? (
          <Box>
            <Text fw={800} size="lg">
              {data.learner.name}
            </Text>
            <Text size="sm" c="dimmed">
              {[data.stage?.levelName, data.stage?.name ?? 'No current stage']
                .filter(Boolean)
                .join(' · ')}{' '}
              · {creditText(data.credits)}
            </Text>
          </Box>
        ) : (
          'Learner'
        )
      }
    >
      {!data ? (
        <Group justify="center" p="xl">
          <Loader />
        </Group>
      ) : (
        <Tabs value={activeTab} onChange={setTab} keepMounted={false}>
          <Tabs.List mb="md">
            {isStaff && <Tabs.Tab value="reflection">Reflection</Tabs.Tab>}
            {isStaff && <Tabs.Tab value="assessment">Assessment</Tabs.Tab>}
            <Tabs.Tab value="credits">Credits</Tabs.Tab>
            {data.incidents.length > 0 && (
              <Tabs.Tab value="incidents">Incidents ({data.incidents.length})</Tabs.Tab>
            )}
          </Tabs.List>
          <Tabs.Panel value="incidents">
            <Stack gap="sm">
              {data.incidents.map((incident) => (
                <Card key={incident.id} withBorder radius="md" padding="sm">
                  <Group justify="space-between" gap="xs" wrap="wrap">
                    <Text size="sm" fw={700}>
                      {incident.kind} · {incident.lesson}
                    </Text>
                    <Badge variant="light" color={incident.reviewed ? 'teal' : 'red'} size="sm">
                      {incident.reviewed ? 'Reviewed' : 'Not reviewed'}
                    </Badge>
                  </Group>
                  <Text size="sm" mt={4} style={{ whiteSpace: 'pre-wrap' }}>
                    {incident.whatHappened}
                  </Text>
                  {incident.actionTaken && (
                    <Text size="sm" c="dimmed" mt={4}>
                      Action taken: {incident.actionTaken}
                    </Text>
                  )}
                  <Text size="xs" c="dimmed" mt={4}>
                    {incident.parentInformed ? 'Parent informed' : 'Parent not informed'}
                    {incident.reportedBy ? ` · Reported by ${incident.reportedBy}` : ''}
                  </Text>
                </Card>
              ))}
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="reflection">
            <ReflectionTab
              key={`${data.learner.id}-${data.reflectLesson?.id}`}
              data={data}
              reload={reload}
            />
          </Tabs.Panel>
          <Tabs.Panel value="assessment">
            <AssessmentTab key={data.learner.id} data={data} reload={reload} />
          </Tabs.Panel>
          <Tabs.Panel value="credits">
            <CreditsTab
              data={data}
              onFollowUp={() => {
                const alert = absences.find((item) => item.learnerId === data.learner.id)
                if (alert) {
                  onFollowUp(alert)
                }
              }}
            />
          </Tabs.Panel>
        </Tabs>
      )}
    </Drawer>
  )
}

function ReadOnlyField({ label, value }: { label: string; value: string | null }) {
  return (
    <Box>
      <Text size="sm" fw={700}>
        {label}
      </Text>
      <Text size="sm" c={value ? undefined : 'dimmed'} style={{ whiteSpace: 'pre-wrap' }}>
        {value || '—'}
      </Text>
    </Box>
  )
}

function ReflectionTab({ data, reload }: { data: LearnerData; reload: () => void }) {
  const canReflect = useCan('learner.reflect')
  const canComment = useCan('learner.comment')
  const lesson = data.reflectLesson
  const current = data.reflections.find((reflection) => reflection.lessonId === lesson?.id)
  const [note, setNote] = useState({
    strongPoints: current?.strongPoints ?? '',
    weakPoints: current?.weakPoints ?? '',
    nextFocus: current?.nextFocus ?? '',
  })
  const [comment, setComment] = useState(data.comment?.body ?? '')
  const [busy, setBusy] = useState(false)
  const earlier = data.reflections.filter((reflection) => reflection.lessonId !== lesson?.id)
  const fields = [
    ['strongPoints', 'Strong points', 'Skills they picked up well'],
    ['weakPoints', 'Weak points', 'Skills they could not get yet'],
    ['nextFocus', 'Focus for next lesson', 'What to work on next'],
  ] as const

  return (
    <Stack gap="md">
      {lesson ? (
        <>
          <Text size="sm" c="dimmed">
            {lesson.dateLabel} · {lesson.className}
            {!canReflect && current?.author ? ` · written by ${current.author}` : ''}
          </Text>
          {fields.map(([key, label, placeholder]) =>
            canReflect ? (
              <Textarea
                key={key}
                label={label}
                placeholder={placeholder}
                autosize
                minRows={2}
                value={note[key]}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  setNote((previous) => ({ ...previous, [key]: value }))
                }}
              />
            ) : (
              <ReadOnlyField key={key} label={label} value={current?.[key] ?? null} />
            )
          )}
          {canReflect && (
            <Button
              style={{ alignSelf: 'flex-start' }}
              loading={busy}
              onClick={() =>
                post(
                  urlFor('learner_progress.reflection', { id: data.learner.id }),
                  { lessonId: lesson.id, ...note },
                  reload,
                  setBusy
                )
              }
            >
              Save reflection
            </Button>
          )}
        </>
      ) : (
        <Text size="sm" c="dimmed">
          No lessons have happened yet in {data.term.name} for this learner’s stage.
        </Text>
      )}

      <Divider />
      <Box>
        <Text size="sm" fw={700} mb={4}>
          Head coach comment · {data.term.name}
        </Text>
        {canComment ? (
          <Stack gap="xs">
            <Textarea
              aria-label="Head coach comment"
              placeholder="Comment for the teacher"
              autosize
              minRows={2}
              value={comment}
              onChange={(event) => setComment(event.currentTarget.value)}
            />
            <Button
              style={{ alignSelf: 'flex-start' }}
              loading={busy}
              disabled={!comment.trim()}
              onClick={() =>
                post(
                  urlFor('learner_progress.comment', { id: data.learner.id }),
                  { termId: data.term.id, body: comment },
                  reload,
                  setBusy
                )
              }
            >
              Save comment
            </Button>
          </Stack>
        ) : (
          <>
            <Text
              size="sm"
              c={data.comment ? undefined : 'dimmed'}
              style={{ whiteSpace: 'pre-wrap' }}
            >
              {data.comment?.body ?? 'No comment yet.'}
            </Text>
            <Text size="xs" c="dimmed" mt={4}>
              {data.comment?.author ? `${data.comment.author} · ${data.comment.updatedOn}. ` : ''}
              Only the head coach can edit this.
            </Text>
          </>
        )}
      </Box>

      {earlier.length > 0 && (
        <>
          <Divider />
          <Text size="sm" fw={700}>
            Earlier lessons
          </Text>
          {earlier.map((reflection) => (
            <Box
              key={reflection.lessonId}
              p="sm"
              style={{ background: 'var(--mantine-color-gray-0)', borderRadius: 8 }}
            >
              <Text size="sm" fw={700}>
                {reflection.dateLabel} · {reflection.className}
              </Text>
              {(
                [
                  ['Strong', reflection.strongPoints],
                  ['Weak', reflection.weakPoints],
                  ['Next', reflection.nextFocus],
                ] as const
              ).map(([label, value]) => (
                <Text key={label} size="sm">
                  <Text span fw={600}>
                    {label}:
                  </Text>{' '}
                  {value || '—'}
                </Text>
              ))}
            </Box>
          ))}
        </>
      )}
    </Stack>
  )
}

const SCORE_OPTIONS = [
  { value: '0', label: '0 Not yet' },
  { value: '1', label: '1 Developing' },
  { value: '2', label: '2 Secure' },
]

function AssessmentTab({ data, reload }: { data: LearnerData; reload: () => void }) {
  const canAssess = useCan('learner.assess')
  const canPlace = useCan('learner.place')
  const assessment = data.assessment
  const [scores, setScores] = useState<Record<string, number>>(assessment.scores)
  const [busy, setBusy] = useState(false)
  const confirmed = Boolean(assessment.confirmedOn)
  const scored = assessment.skills.filter((skill) => scores[skill.id] !== undefined).length
  const done = assessment.skills.length > 0 && scored === assessment.skills.length
  const total = assessment.skills.reduce((sum, skill) => sum + (scores[skill.id] ?? 0), 0)
  const passes = total >= assessment.passMark
  const changed = JSON.stringify(scores) !== JSON.stringify(assessment.scores)
  const moveOnLabel = assessment.nextStage
    ? `Move on to ${assessment.nextStage.name}`
    : `Finish ${data.stage?.levelName ?? 'the level'}`

  if (!data.stage) {
    return (
      <Text size="sm" c="dimmed">
        This learner has no current stage to assess.
      </Text>
    )
  }
  return (
    <Stack gap="md">
      {data.placements.map((placement, index) => (
        <Alert key={index} color="teal" variant="light">
          {placement.confirmedBy ?? 'The head coach'} confirmed on {placement.confirmedOn}:{' '}
          {placement.decision === 'repeat'
            ? `repeat ${placement.from}`
            : placement.to
              ? `${placement.from} → ${placement.to}`
              : `finished after ${placement.from}`}
          .
        </Alert>
      ))}
      <Text size="sm" c="dimmed">
        End of {data.term.name} · {data.stage.name} · score each skill 0 (not yet), 1 (developing)
        or 2 (secure)
      </Text>
      {assessment.skills.length === 0 ? (
        <Text size="sm" c="dimmed">
          This stage has no skills set up in Programs yet.
        </Text>
      ) : (
        assessment.skills.map((skill) => (
          <Box key={skill.id}>
            <Text size="sm" fw={700}>
              {skill.name}
            </Text>
            {skill.passCriteria && (
              <Text size="xs" c="dimmed" mb={4}>
                {skill.passCriteria}
              </Text>
            )}
            <SegmentedControl
              size="xs"
              fullWidth
              data={SCORE_OPTIONS}
              value={scores[skill.id] === undefined ? '' : String(scores[skill.id])}
              disabled={!canAssess || confirmed}
              onChange={(value) =>
                setScores((previous) => ({ ...previous, [skill.id]: Number(value) }))
              }
            />
          </Box>
        ))
      )}
      {assessment.skills.length > 0 && (
        <Card withBorder radius="md" padding="sm" bg="gray.0">
          <Group justify="space-between" gap="xs">
            <Text fw={800}>
              Total {total} / {assessment.maxTotal}
            </Text>
            <Text size="sm" c="dimmed">
              Pass mark {assessment.passMark}
            </Text>
          </Group>
          <Text size="sm" mt={4}>
            {done
              ? passes
                ? `Suggested: ${moveOnLabel.toLowerCase()}`
                : `Suggested: repeat ${data.stage.name}`
              : `${assessment.skills.length - scored} of ${assessment.skills.length} skills left to score`}
          </Text>
        </Card>
      )}
      {!confirmed && assessment.submittedOn && (
        <Text size="sm" c="dimmed">
          Sent to the head coach on {assessment.submittedOn}
          {assessment.submittedBy ? ` by ${assessment.submittedBy}` : ''}.
        </Text>
      )}
      {canAssess && !confirmed && (
        <Button
          style={{ alignSelf: 'flex-start' }}
          disabled={!done || (Boolean(assessment.submittedOn) && !changed)}
          loading={busy}
          onClick={() =>
            post(
              urlFor('learner_progress.assessment', { id: data.learner.id }),
              {
                termId: data.term.id,
                scores: Object.entries(scores).map(([skillId, score]) => ({
                  skillId: Number(skillId),
                  score,
                })),
              },
              reload,
              setBusy
            )
          }
        >
          {assessment.submittedOn ? 'Send updated scores' : 'Send to head coach'}
        </Button>
      )}
      {canPlace &&
        !confirmed &&
        (assessment.submittedOn ? (
          <Group gap="xs">
            {(['advance', 'repeat'] as const).map((decision) => (
              <Button
                key={decision}
                variant={(decision === 'advance') === passes ? 'filled' : 'default'}
                loading={busy}
                onClick={() =>
                  post(
                    urlFor('learner_progress.placement', { id: data.learner.id }),
                    { termId: data.term.id, decision },
                    reload,
                    setBusy
                  )
                }
              >
                {decision === 'advance' ? moveOnLabel : `Repeat ${data.stage!.name}`}
              </Button>
            ))}
          </Group>
        ) : (
          <Text size="sm" c="dimmed">
            The teacher hasn’t sent scores yet.
          </Text>
        ))}
      {!canAssess && !canPlace && !confirmed && (
        <Text size="sm" c="dimmed">
          {assessment.submittedOn ? 'Waiting for the head coach to confirm.' : 'Not scored yet.'}
        </Text>
      )}
    </Stack>
  )
}

function CreditsTab({ data, onFollowUp }: { data: LearnerData; onFollowUp: () => void }) {
  const canFollowUp = useCan('parent.follow_up')
  const canAttend = useCan('attendance.take')
  const { credits } = data
  const emailed = data.followUps.find((followUp) => followUp.forCurrentStreak)
  return (
    <Stack gap="md">
      <Card withBorder radius="md" padding="md" bg="gray.0">
        <Text size="sm" fw={700}>
          {credits.plan ? `${credits.plan} plan` : 'No plan this swim year'}
        </Text>
        <Group gap={6} align="baseline" mt={4}>
          <Text fz={28} fw={800}>
            {credits.left}
          </Text>
          <Text size="sm" c="dimmed">
            {credits.left === 1 ? 'credit left' : 'credits left'}
          </Text>
        </Group>
        <Progress
          value={credits.allowed ? Math.round((credits.used / credits.allowed) * 100) : 0}
          mt="xs"
          radius="xl"
        />
        <Text size="sm" c="dimmed" mt={4}>
          {credits.used} of {credits.allowed} used this swim year
        </Text>
      </Card>

      <Box>
        <Text size="sm" fw={700} mb={6}>
          Attendance in {data.term.name}
        </Text>
        {data.attendance.length === 0 ? (
          <Text size="sm" c="dimmed">
            No lessons yet.
          </Text>
        ) : (
          <SimpleGrid cols={{ base: 4, xs: 6 }} spacing={6}>
            {data.attendance.map((lesson) => {
              const style = lesson.status ? MARK_STYLE[lesson.status] : null
              return (
                <Box
                  key={lesson.lessonId}
                  p={6}
                  ta="center"
                  title={`${lesson.className}${lesson.isMakeup ? ' (make-up)' : ''}`}
                  style={{
                    borderRadius: 8,
                    background: style
                      ? `var(--mantine-color-${style.color}-0)`
                      : 'var(--mantine-color-gray-0)',
                  }}
                >
                  <Text size="xs" c="dimmed">
                    {lesson.dateLabel}
                  </Text>
                  <Text fw={800} c={style ? `${style.color}.8` : 'dimmed'}>
                    {style?.label ?? '·'}
                    {lesson.isMakeup ? ' M' : ''}
                  </Text>
                </Box>
              )
            })}
          </SimpleGrid>
        )}
        <Text size="xs" c="dimmed" mt={6}>
          P present · L late · A absent · · not marked · M make-up lesson
        </Text>
      </Box>

      {data.followUps.length > 0 && (
        <Stack gap={4}>
          {data.followUps.map((followUp, index) => (
            <Text key={index} size="sm">
              <IconMail size={14} style={{ verticalAlign: -2 }} /> Parent emailed {followUp.sentOn}
              {followUp.sentBy ? ` by ${followUp.sentBy}` : ''} about {followUp.missed} missed
              lessons.
            </Text>
          ))}
        </Stack>
      )}
      {canFollowUp && data.streak && !emailed && (
        <Button
          style={{ alignSelf: 'flex-start' }}
          onClick={onFollowUp}
          disabled={!data.learner.parentEmail}
        >
          Follow up with parent
        </Button>
      )}
      {!canAttend && (
        <Text size="xs" c="dimmed">
          Attendance is taken by the deck supervisor or an administrator.
        </Text>
      )}
    </Stack>
  )
}

/** Reports something that happened at a lesson, optionally about one of its learners. */
const DEBRIEF_FIELDS = [
  { key: 'good', label: 'The good', description: 'What went well' },
  { key: 'bad', label: 'The bad', description: "What didn't go to plan" },
  { key: 'ugly', label: 'The ugly', description: 'Anything that went wrong' },
] as const

/** The instructor's comment on a taught lesson. Anyone without lesson.debrief reads it only. */
function DebriefModal({ lesson, onClose }: { lesson: CycleLesson | null; onClose: () => void }) {
  const isPhone = useMediaQuery('(max-width: 36em)')
  return (
    <Drawer
      opened={lesson !== null}
      onClose={onClose}
      position="right"
      size={isPhone ? '100%' : 520}
      title={<Text fw={800}>How did the lesson go?</Text>}
    >
      {lesson && <DebriefForm key={lesson.id} lesson={lesson} onClose={onClose} />}
    </Drawer>
  )
}

function DebriefForm({ lesson, onClose }: { lesson: CycleLesson; onClose: () => void }) {
  const canDebrief = useCan('lesson.debrief')
  const [values, setValues] = useState({
    good: lesson.debrief?.good ?? '',
    bad: lesson.debrief?.bad ?? '',
    ugly: lesson.debrief?.ugly ?? '',
  })
  const [busy, setBusy] = useState(false)
  const empty = !values.good.trim() && !values.bad.trim() && !values.ugly.trim()
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        {lesson.dayLabel} · {lesson.time} · {lesson.className}
        {lesson.debrief?.by ? ` · Last written by ${lesson.debrief.by}, ${lesson.debrief.at}` : ''}
      </Text>
      {DEBRIEF_FIELDS.map((field) => (
        <Textarea
          key={field.key}
          label={field.label}
          description={field.description}
          autosize
          minRows={2}
          readOnly={!canDebrief}
          value={values[field.key]}
          onChange={(event) => {
            const value = event.currentTarget.value
            setValues((current) => ({ ...current, [field.key]: value }))
          }}
        />
      ))}
      <Group gap="xs">
        {canDebrief && (
          <Button
            loading={busy}
            disabled={empty}
            onClick={() =>
              post(urlFor('class_lessons.debrief', { id: lesson.id }), values, onClose, setBusy)
            }
          >
            Save comment
          </Button>
        )}
        <Button variant="default" onClick={onClose}>
          {canDebrief ? 'Cancel' : 'Close'}
        </Button>
      </Group>
    </Stack>
  )
}

function IncidentModal({
  lesson,
  roster,
  onClose,
}: {
  lesson: CycleLesson | null
  roster: StageLearner[]
  onClose: () => void
}) {
  const isPhone = useMediaQuery('(max-width: 36em)')
  return (
    <Drawer
      opened={lesson !== null}
      onClose={onClose}
      position="right"
      size={isPhone ? '100%' : 520}
      title={<Text fw={800}>Report an incident</Text>}
    >
      {lesson && <IncidentForm key={lesson.id} lesson={lesson} roster={roster} onClose={onClose} />}
    </Drawer>
  )
}

function IncidentForm({
  lesson,
  roster,
  onClose,
}: {
  lesson: CycleLesson
  roster: StageLearner[]
  onClose: () => void
}) {
  const [learnerIds, setLearnerIds] = useState<string[]>([])
  const [kind, setKind] = useState<string | null>(null)
  const [occurredTime, setOccurredTime] = useState('')
  const [whatHappened, setWhatHappened] = useState('')
  const [actionTaken, setActionTaken] = useState('')
  const [parentInformed, setParentInformed] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        {lesson.dayLabel} · {lesson.time} · {lesson.className}
      </Text>
      <MultiSelect
        label="Learners involved"
        description="Leave empty if it concerns the whole class or no learner"
        placeholder={learnerIds.length ? undefined : 'No learners'}
        data={roster.map((kid) => ({ value: String(kid.id), label: kid.name }))}
        value={learnerIds}
        onChange={setLearnerIds}
        searchable
        clearable
        hidePickedOptions
      />
      <Group grow align="flex-start" wrap="wrap">
        <Select
          label="Type"
          placeholder="Choose a type"
          data={INCIDENT_KINDS}
          value={kind}
          onChange={setKind}
          required
          miw={180}
        />
        <TextInput
          label="Time"
          type="time"
          value={occurredTime}
          onChange={(event) => setOccurredTime(event.currentTarget.value)}
          miw={140}
        />
      </Group>
      <Textarea
        label="What happened"
        autosize
        minRows={3}
        required
        value={whatHappened}
        onChange={(event) => setWhatHappened(event.currentTarget.value)}
      />
      <Textarea
        label="Action taken"
        autosize
        minRows={2}
        value={actionTaken}
        onChange={(event) => setActionTaken(event.currentTarget.value)}
      />
      <Checkbox
        label="Parent has been informed"
        checked={parentInformed}
        onChange={(event) => setParentInformed(event.currentTarget.checked)}
      />
      <Group gap="xs">
        <Button
          color="red"
          loading={busy}
          disabled={!kind || !whatHappened.trim()}
          onClick={() =>
            post(
              urlFor('incident_reports.store'),
              {
                lessonId: lesson.id,
                learnerIds: learnerIds.map(Number),
                kind,
                occurredTime: occurredTime || undefined,
                whatHappened,
                actionTaken: actionTaken || undefined,
                parentInformed,
              },
              onClose,
              setBusy
            )
          }
        >
          Submit report
        </Button>
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
      </Group>
      <Text size="xs" c="dimmed">
        Admins and the head coach see new reports under Needs your attention.
      </Text>
    </Stack>
  )
}

function FollowUpModal({
  alert,
  termId,
  onClose,
}: {
  alert: AbsenceAlert | null
  termId: number
  onClose: () => void
}) {
  const { data } = useLearnerData(alert?.learnerId ?? null, termId, null)
  const compact = useMediaQuery('(max-width: 36em), (max-height: 31.25em)')
  const schoolName =
    usePage<{ activeSchool?: { name: string } }>().props.activeSchool?.name ?? 'Your swim school'
  const draft = useMemo(() => {
    if (!data || !alert) {
      return null
    }
    const first = data.learner.firstName
    const left = data.credits.left
    return {
      subject: `We've missed ${first} at swimming`,
      body: [
        `Dear ${data.learner.parentName ?? 'Parent'},`,
        '',
        `${first} has missed the last ${alert.missed} lessons${data.stage ? ` of ${data.stage.name}` : ''}. We'd love to see ${first} back in the pool.`,
        '',
        `Is everything all right? ${
          left > 0
            ? `If the lesson time doesn't suit, reply to this email and we can arrange a make-up lesson. ${first} has ${plural(left, 'lesson credit')} left.`
            : 'Just reply to this email to let us know.'
        }`,
        '',
        'Kind regards,',
        schoolName,
      ].join('\n'),
    }
  }, [data, alert, schoolName])
  return (
    <Modal
      opened={alert !== null}
      onClose={onClose}
      size="lg"
      fullScreen={compact}
      title={
        <Text fw={800}>Follow up with {data?.learner.firstName ?? 'the learner'}’s parent</Text>
      }
    >
      {!data || !alert ? (
        <Group justify="center" p="xl">
          <Loader />
        </Group>
      ) : (
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            Missed {alert.missed} lessons in a row{alert.stageName ? ` · ${alert.stageName}` : ''}
          </Text>
          <Box>
            <Text size="sm" fw={700}>
              To
            </Text>
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {data.learner.parentName ?? 'Parent'} · {data.learner.parentEmail ?? 'no email'}
            </Text>
            <Text size="xs" c="dimmed">
              From the contact on the sign-up. Replies come to your email.
            </Text>
          </Box>
          {draft && (
            <FollowUpForm
              key={alert.learnerId}
              draft={draft}
              learnerId={alert.learnerId}
              canSend={Boolean(data.learner.parentEmail)}
              onClose={onClose}
            />
          )}
          <Text size="xs" c="dimmed">
            The email is logged on the learner. The alert clears once they attend again.
          </Text>
        </Stack>
      )}
    </Modal>
  )
}

function FollowUpForm({
  draft,
  learnerId,
  canSend,
  onClose,
}: {
  draft: { subject: string; body: string }
  learnerId: number
  canSend: boolean
  onClose: () => void
}) {
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <TextInput
        label="Subject"
        value={subject}
        onChange={(event) => setSubject(event.currentTarget.value)}
      />
      <Textarea
        label="Message"
        autosize
        minRows={8}
        value={body}
        onChange={(event) => setBody(event.currentTarget.value)}
      />
      <Group gap="xs">
        <Button
          loading={busy}
          disabled={!canSend || !subject.trim() || !body.trim()}
          onClick={() =>
            post(
              urlFor('learner_progress.follow_up', { id: learnerId }),
              { subject, body },
              onClose,
              setBusy
            )
          }
        >
          Send email
        </Button>
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
      </Group>
    </>
  )
}

type LessonPlanData = {
  swimmingClass: Data.SwimmingClass
  lessonPhases: LessonPhaseOption[]
  lessonSkillBank: Data.SwimmingClass['skills']
  canManageLessons: boolean
  lessonId: number
}

/** A lesson's plan beside the dashboard, laid out like the printed lesson plan sheet. */
function LessonPlanDrawer({
  lessonId,
  today,
  href,
  onClose,
}: {
  lessonId: number | null
  today: string
  href: string | null
  onClose: () => void
}) {
  const isPhone = useMediaQuery('(max-width: 36em)')
  const [data, setData] = useState<LessonPlanData | null>(null)
  // Bumped after a review step so the drawer shows the plan's new status.
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!lessonId) {
      return
    }
    let cancelled = false
    fetch(urlFor('home.lesson_plan', { id: lessonId }), { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: LessonPlanData | null) => {
        if (!cancelled) {
          setData(json)
        }
      })
    return () => {
      cancelled = true
    }
  }, [lessonId, version])
  const current = data && data.lessonId === lessonId ? data : null
  const lesson = current?.swimmingClass.lessons.find((item) => item.id === lessonId)

  return (
    <Drawer
      opened={lessonId !== null}
      onClose={onClose}
      position="right"
      size={isPhone ? '100%' : 640}
      title={<Text fw={800}>Lesson plan</Text>}
    >
      {!current || !lesson ? (
        <Group justify="center" p="xl">
          <Loader />
        </Group>
      ) : (
        <Stack gap="md">
          <Box mx="calc(var(--mantine-spacing-md) * -1)">
            <LessonReviewBar
              lessonId={lesson.id}
              plan={lesson.plan}
              hasActivities={lesson.activities.length > 0}
              canEdit={current.canManageLessons}
              taught={lesson.date.raw <= today}
              onChanged={() => setVersion((value) => value + 1)}
            />
          </Box>
          <div className="lesson-plan-view">
            <LessonPlanPrintSheet
              lesson={lesson}
              swimmingClass={current.swimmingClass}
              skills={lessonSkills(lesson, current.swimmingClass.skills, current.lessonSkillBank)}
              groups={lessonActivityGroups(
                lesson,
                current.swimmingClass.skills,
                current.lessonPhases
              )}
              timeRange={lessonTimeRange(
                current.swimmingClass,
                lesson.durationMinutes,
                lesson.startTime?.raw
              )}
            />
          </div>
          {href && (
            <Button
              component={Link}
              href={href}
              variant="default"
              style={{ alignSelf: 'flex-start' }}
            >
              Open on the class page to edit or print
            </Button>
          )}
        </Stack>
      )}
    </Drawer>
  )
}
