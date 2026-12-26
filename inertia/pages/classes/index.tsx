import { useState } from 'react'
import {
  Box,
  Card,
  Container,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  Title,
} from '@mantine/core'
import type { Data } from '@generated/data'
import type { InertiaProps } from '~/types'
import ClassCard from '~/components/class_card'
import ClassesEmptyState from '~/components/classes_empty_state'

type ClassOption = { curriculumClassId: number; name: string }

type PageProps = InertiaProps<{
  classes: Data.SwimmingClass[]
  placements: (ClassOption & { program: string; level: string; stage: string })[]
  library: ClassOption[]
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

export default function ClassesIndex({ classes, placements, library, leadStageIds }: PageProps) {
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

  return (
    <Container size="xl" py="xl">
      <Stack gap="lg">
        <Box>
          <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.16em">
            School
          </Text>
          <Title order={1}>Classes</Title>
          <Text c="dimmed" size="lg" maw={720}>
            Weekly classes across every program, level, and stage.
          </Text>
        </Box>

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
    </Container>
  )
}
