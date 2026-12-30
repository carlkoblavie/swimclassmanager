import { useState } from 'react'
import {
  Box,
  Button,
  Card,
  Drawer,
  Container,
  Group,
  NativeSelect,
  Select,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  Title,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconCalendar } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import type { InertiaProps } from '~/types'
import ClassCard from '~/components/class_card'
import ClassesEmptyState from '~/components/classes_empty_state'
import ScheduleLessonsForm from '~/components/schedule_lessons_form'
import { Guard } from '~/utils/permissions'

type ClassOption = { curriculumClassId: number; name: string }
type Placement = ClassOption & { program: string; level: string; stage: string; levelId: number }

type PageProps = InertiaProps<{
  classes: Data.SwimmingClass[]
  placements: Placement[]
  library: ClassOption[]
  // Managers only: the open cycles lessons can be scheduled in, as in Programs.
  scheduleYears: Data.SwimYear[] | null
  scheduleTermId: number | null
  // Stages the current instructor leads; null for managers (no lead/assist split).
  leadStageIds: number[] | null
}>

type StatusFilter = 'all' | 'active' | 'cancelled'

const ALL = 'all'

function options(values: (string | undefined)[]) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) =>
    a.localeCompare(b)
  )
}

/**
 * Schedules a curriculum class's lessons from the Classes page: pick the cycle and the class
 * (a stage's placement in a Level), then the same form Programs shows under the class.
 */
function ScheduleLessonsDrawer({
  opened,
  onClose,
  placements,
  scheduleYears,
  scheduleTermId,
  initialPlacement,
}: {
  opened: boolean
  onClose: () => void
  placements: Placement[]
  scheduleYears: Data.SwimYear[]
  scheduleTermId: number | null
  initialPlacement: string | null
}) {
  const isPhone = useMediaQuery('(max-width: 36em)')
  const terms = scheduleYears.flatMap((year) =>
    year.terms.map((term) => ({ ...term, yearName: year.name }))
  )
  const [termId, setTermId] = useState(String(scheduleTermId ?? terms[0]?.id ?? ''))
  const [placementKey, setPlacementKey] = useState<string | null>(initialPlacement)
  const term = terms.find((entry) => String(entry.id) === termId) ?? null
  const placement =
    placements.find((row) => `${row.levelId}:${row.curriculumClassId}` === placementKey) ?? null

  const groups = new Map<string, { value: string; label: string }[]>()
  for (const row of placements) {
    const group = `${row.program} · ${row.level} · ${row.stage}`
    const value = `${row.levelId}:${row.curriculumClassId}`
    const items = groups.get(group) ?? []
    if (!items.some((item) => item.value === value)) items.push({ value, label: row.name })
    groups.set(group, items)
  }

  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size={isPhone ? '100%' : 560}
      title={<Text fw={800}>Schedule lessons</Text>}
    >
      {terms.length === 0 ? (
        <Text size="sm" c="dimmed">
          There&apos;s no current or upcoming cycle. Add one under Settings → Swim years first.
        </Text>
      ) : (
        <Stack gap="md">
          <NativeSelect
            label="Cycle"
            value={termId}
            onChange={(event) => setTermId(event.currentTarget.value)}
            data={scheduleYears.map((year) => ({
              group: year.name,
              items: year.terms.map((entry) => ({
                value: String(entry.id),
                label: `${entry.name} · ${entry.startsOn.formatted} – ${entry.endsOn.formatted}`,
              })),
            }))}
          />
          <Select
            label="Class"
            placeholder="Pick a class"
            searchable
            nothingFoundMessage="No class matches"
            value={placementKey}
            onChange={setPlacementKey}
            data={[...groups].map(([group, items]) => ({ group, items }))}
            comboboxProps={{ withinPortal: true }}
          />
          {term && placement ? (
            // Keyed by cycle and class: a new choice restarts the form on its dates.
            <ScheduleLessonsForm
              key={`${term.id}-${placementKey}`}
              term={term}
              levelId={placement.levelId}
              curriculumClassId={placement.curriculumClassId}
              onClose={onClose}
            />
          ) : (
            <Text size="sm" c="dimmed">
              Pick a class to choose its dates, weekdays and time.
            </Text>
          )}
        </Stack>
      )}
    </Drawer>
  )
}

export default function ClassesIndex({
  classes,
  placements,
  library,
  scheduleYears,
  scheduleTermId,
  leadStageIds,
}: PageProps) {
  const [scheduling, setScheduling] = useState(false)
  const [programFilter, setProgramFilter] = useState(ALL)
  const [levelFilter, setLevelFilter] = useState(ALL)
  const [stageFilter, setStageFilter] = useState(ALL)
  const [classFilter, setClassFilter] = useState(ALL)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')

  const activeCount = classes.filter((item) => !item.isCancelled).length
  const cancelledCount = classes.length - activeCount

  // Keep scheduled classes filterable even after their curriculum placement changes.
  const rows = [
    ...placements,
    ...classes.map((item) => ({
      program: item.level?.programName,
      level: item.level?.name,
      stage: item.stage?.name,
      curriculumClassId: item.curriculumClassId,
      name: item.name,
      scheduled: item,
    })),
  ]
  const programOptions = options(rows.map((row) => row.program))
  const inProgram = rows.filter((row) => programFilter === ALL || row.program === programFilter)
  const levelOptions = options(inProgram.map((row) => row.level))
  const inLevel = inProgram.filter((row) => levelFilter === ALL || row.level === levelFilter)
  const stageOptions = options(inLevel.map((row) => row.stage))
  const inStage = inLevel.filter((row) => stageFilter === ALL || row.stage === stageFilter)
  const classOptions = new Map<string, string>()
  if (programFilter === ALL && levelFilter === ALL && stageFilter === ALL) {
    for (const item of library) classOptions.set(String(item.curriculumClassId), item.name)
  }
  for (const row of inStage) {
    if (row.curriculumClassId) classOptions.set(String(row.curriculumClassId), row.name)
  }
  const matching = inStage.flatMap((row) =>
    'scheduled' in row && (classFilter === ALL || String(row.curriculumClassId) === classFilter)
      ? [row.scheduled]
      : []
  )
  const visibleClasses = matching.filter(
    (item) => statusFilter === 'all' || item.isCancelled === (statusFilter === 'cancelled')
  )
  const needLessonsCount = visibleClasses.filter((item) => item.lessons.length === 0).length
  // The filters narrowed to one class in one Level: Schedule lessons starts on it.
  const filteredKeys = new Set(
    placements
      .filter(
        (row) =>
          (programFilter === ALL || row.program === programFilter) &&
          (levelFilter === ALL || row.level === levelFilter) &&
          (stageFilter === ALL || row.stage === stageFilter) &&
          classFilter !== ALL &&
          String(row.curriculumClassId) === classFilter
      )
      .map((row) => `${row.levelId}:${row.curriculumClassId}`)
  )
  const filteredPlacement = filteredKeys.size === 1 ? [...filteredKeys][0] : null

  return (
    <Container size="xl" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-end" gap="md">
          <Box>
            <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.16em">
              School
            </Text>
            <Title order={1}>Classes</Title>
            <Text c="dimmed" size="lg" maw={720}>
              Weekly classes across every program, level, and stage.
            </Text>
          </Box>
          {scheduleYears && placements.length > 0 && (
            <Guard for="lesson.generate">
              <Button leftSection={<IconCalendar size={16} />} onClick={() => setScheduling(true)}>
                Schedule lessons
              </Button>
            </Guard>
          )}
        </Group>

        {classes.length === 0 && placements.length === 0 && library.length === 0 ? (
          <ClassesEmptyState />
        ) : (
          <>
            <Group justify="space-between" align="center" gap="md" wrap="wrap">
              <Group gap="md" w="100%">
                <Tabs
                  value={statusFilter}
                  onChange={(value) => setStatusFilter((value as StatusFilter) ?? 'active')}
                  variant="pills"
                >
                  <Tabs.List bg="gray.1" p={4} style={{ borderRadius: 14 }}>
                    <Tabs.Tab value="active">Active ({activeCount})</Tabs.Tab>
                    <Tabs.Tab value="cancelled">Cancelled ({cancelledCount})</Tabs.Tab>
                    <Tabs.Tab value="all">All ({classes.length})</Tabs.Tab>
                  </Tabs.List>
                </Tabs>
                <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" w="100%">
                  <NativeSelect
                    aria-label="Filter by program"
                    value={programFilter}
                    onChange={(event) => {
                      setProgramFilter(event.currentTarget.value)
                      setLevelFilter(ALL)
                      setStageFilter(ALL)
                      setClassFilter(ALL)
                    }}
                    data={[
                      { value: ALL, label: 'All programs' },
                      ...programOptions.map((value) => ({ value, label: value })),
                    ]}
                  />
                  <NativeSelect
                    aria-label="Filter by level"
                    value={levelFilter}
                    onChange={(event) => {
                      setLevelFilter(event.currentTarget.value)
                      setStageFilter(ALL)
                      setClassFilter(ALL)
                    }}
                    data={[
                      { value: ALL, label: 'All levels' },
                      ...levelOptions.map((value) => ({ value, label: value })),
                    ]}
                  />
                  <NativeSelect
                    aria-label="Filter by stage"
                    value={stageFilter}
                    onChange={(event) => {
                      setStageFilter(event.currentTarget.value)
                      setClassFilter(ALL)
                    }}
                    data={[
                      { value: ALL, label: 'All stages' },
                      ...stageOptions.map((value) => ({ value, label: value })),
                    ]}
                  />
                  <NativeSelect
                    aria-label="Filter by class"
                    value={classFilter}
                    onChange={(event) => setClassFilter(event.currentTarget.value)}
                    data={[
                      { value: ALL, label: 'All classes' },
                      ...[...classOptions]
                        .sort((a, b) => a[1].localeCompare(b[1]))
                        .map(([value, label]) => ({ value, label })),
                    ]}
                  />
                </SimpleGrid>
              </Group>
              <Text c="dimmed" size="sm">
                {visibleClasses.length} {visibleClasses.length === 1 ? 'class' : 'classes'} ·{' '}
                {needLessonsCount} need lessons
              </Text>
            </Group>

            {visibleClasses.length === 0 ? (
              <Card withBorder shadow="none" radius="md">
                <Text fw={700}>
                  {classFilter !== ALL && matching.length === 0
                    ? 'No scheduled classes for this selection yet.'
                    : 'No classes match these filters.'}
                </Text>
                <Text c="dimmed" size="sm">
                  Try another program, level, stage, class, or status.
                </Text>
              </Card>
            ) : leadStageIds === null ? (
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                {visibleClasses.map((swimmingClass) => (
                  <ClassCard key={swimmingClass.id} swimmingClass={swimmingClass} />
                ))}
              </SimpleGrid>
            ) : (
              (() => {
                const leadClasses = visibleClasses.filter((item) =>
                  leadStageIds.includes(item.levelStageId)
                )
                const supportingClasses = visibleClasses.filter(
                  (item) => !leadStageIds.includes(item.levelStageId)
                )
                return (
                  <Stack gap="xl">
                    <Box>
                      <Text size="xs" tt="uppercase" c="blue.7" fw={800} lts="0.12em" mb="sm">
                        Classes you lead ({leadClasses.length})
                      </Text>
                      {leadClasses.length === 0 ? (
                        <Text c="dimmed" size="sm">
                          You’re not the lead instructor for any classes here.
                        </Text>
                      ) : (
                        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                          {leadClasses.map((swimmingClass) => (
                            <ClassCard key={swimmingClass.id} swimmingClass={swimmingClass} />
                          ))}
                        </SimpleGrid>
                      )}
                    </Box>
                    <Box>
                      <Text size="xs" tt="uppercase" c="gray.6" fw={800} lts="0.12em" mb="sm">
                        Classes you assist ({supportingClasses.length})
                      </Text>
                      {supportingClasses.length === 0 ? (
                        <Text c="dimmed" size="sm">
                          You’re not assisting any classes here.
                        </Text>
                      ) : (
                        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                          {supportingClasses.map((swimmingClass) => (
                            <ClassCard key={swimmingClass.id} swimmingClass={swimmingClass} />
                          ))}
                        </SimpleGrid>
                      )}
                    </Box>
                  </Stack>
                )
              })()
            )}
          </>
        )}
      </Stack>
      {scheduleYears && (
        // Remounted on each opening, so it starts from the class the filters narrow to.
        <ScheduleLessonsDrawer
          key={scheduling ? 'open' : 'closed'}
          opened={scheduling}
          onClose={() => setScheduling(false)}
          placements={placements}
          scheduleYears={scheduleYears}
          scheduleTermId={scheduleTermId}
          initialPlacement={filteredPlacement}
        />
      )}
    </Container>
  )
}
