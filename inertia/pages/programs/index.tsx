import { Button, Container, Group, Select, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { IconCircleCheck, IconListDetails, IconStack2 } from '@tabler/icons-react'
import { Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import type { InertiaProps, LevelClasses } from '~/types'
import { Guard } from '~/utils/permissions'
import ProgramTable from '~/components/program_table'
import StatCard from '~/components/stat_card'

type PageProps = InertiaProps<{
  programs: Data.Program[]
  classes: Data.SwimmingClass[]
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  termOptions: Data.SwimYear[]
  selectedTermId: number | null
  levelClasses: LevelClasses
  // Lessons per Level across every term, keyed by levelId.
  levelLessonCounts: Record<number, number>
  // Stages this user may schedule for; null = no per-stage restriction (managers).
  leadStageIds: number[] | null
}>

export default function ProgramsIndex({
  programs,
  classes,
  instructorOptions,
  pendingInstructorOptions,
  termOptions,
  selectedTermId,
  levelClasses,
  levelLessonCounts,
  leadStageIds,
}: PageProps) {
  const levels = programs.flatMap((program) => program.levels ?? [])
  const availableLevels = levels.filter((level) => level.available)
  const terms = termOptions.flatMap((swimYear) => swimYear.terms)
  const selectedTerm = terms.find((term) => term.id === selectedTermId) ?? null
  const termData = termOptions.map((swimYear) => ({
    group: swimYear.name,
    items: swimYear.terms.map((term) => ({ value: String(term.id), label: term.name })),
  }))

  return (
    <Container size="lg" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={1}>Swim Programs</Title>
            <Text c="dimmed" size="sm">
              The shared curriculum catalog: programs, levels, and your school&apos;s fees and
              availability.
            </Text>
          </div>
          <Group gap="sm" align="flex-end">
            <Select
              label="Term"
              placeholder={terms.length === 0 ? 'No terms yet' : 'Choose a term'}
              data={termData}
              value={selectedTerm ? String(selectedTerm.id) : null}
              disabled={terms.length === 0}
              allowDeselect={false}
              w={200}
              onChange={(termId) =>
                termId &&
                router.get(
                  urlFor('programs.index', {}, { qs: { termId } }),
                  {},
                  { preserveState: true, preserveScroll: true }
                )
              }
            />
            <Guard for="program.manage">
              <Button component={Link} route="programs.create">
                Create program
              </Button>
            </Guard>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <StatCard
            label="Total programs"
            value={programs.length}
            icon={<IconStack2 size={20} stroke={1.6} />}
          />
          <StatCard
            label="Total levels"
            value={levels.length}
            icon={<IconListDetails size={20} stroke={1.6} />}
          />
          <StatCard
            label="Available to your school"
            value={availableLevels.length}
            icon={<IconCircleCheck size={20} stroke={1.6} />}
          />
        </SimpleGrid>

        {programs.length === 0 ? (
          <Text c="dimmed">No programs yet.</Text>
        ) : (
          <ProgramTable
            programs={programs}
            classes={classes}
            levelClasses={levelClasses}
            levelLessonCounts={levelLessonCounts}
            term={selectedTerm}
            leadStageIds={leadStageIds}
            instructorOptions={instructorOptions}
            pendingInstructorOptions={pendingInstructorOptions}
          />
        )}
      </Stack>
    </Container>
  )
}
