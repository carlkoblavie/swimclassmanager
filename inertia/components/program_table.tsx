import { useEffect, useRef, useState } from 'react'
import { router } from '@inertiajs/react'
import { Form, Link } from '@adonisjs/inertia/react'
import {
  ActionIcon,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { IconChevronDown, IconPencil, IconTrash, IconUsersGroup } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import type { LevelClasses, LevelClassRow } from '~/types'
import { Guard, useCan } from '~/utils/permissions'
import StageClassRow from '~/components/stage_class_row'
import { curriculumLinkLabel } from '~/components/curriculum_stage_checklist'
import StageInstructorsModal from '~/components/stage_instructors_modal'

// Mockup's catalog columns: Program | Levels | Status | actions.
const ROW_GRID = {
  display: 'grid',
  gridTemplateColumns: '1fr 90px 130px 110px',
  gap: 16,
  alignItems: 'start',
} as const

type Stage = Data.Level['stages'][number]
type SwimmingClass = Data.SwimmingClass
type Term = Data.SwimYear['terms'][number]

/** What every row needs to schedule: the page's term and this user's lead stages. */
type ScheduleContext = {
  term: Term | null
  // Stages this user may schedule for; null = no per-stage restriction (managers).
  leadStageIds: number[] | null
}

const LEAD_ROLE = 1

function stageInstructorSummary(instructors: Stage['instructors']): string {
  if (!instructors || instructors.length === 0) {
    return 'No instructors assigned'
  }
  const lead = instructors.find((instructor) => instructor.role === LEAD_ROLE)
  const assistants = instructors.filter((instructor) => instructor.role !== LEAD_ROLE)
  const parts = [
    lead ? `Lead: ${lead.label}` : 'No lead',
    assistants.length > 0
      ? `Assistants: ${assistants.map((assistant) => assistant.label).join(', ')}`
      : null,
  ].filter(Boolean)
  return parts.join(' · ')
}

function StageAccordion({
  stage,
  levelId,
  linked,
  rows,
  instances,
  schedule,
  instructorOptions,
  pendingInstructorOptions,
  open,
  onToggle,
}: {
  stage: Stage
  levelId: number
  linked: boolean
  rows: LevelClassRow[]
  // The selected term's class instances in this Level, keyed by curriculum class.
  instances: Map<number, SwimmingClass>
  schedule: ScheduleContext
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  open: boolean
  onToggle: () => void
}) {
  const [instructorsOpen, setInstructorsOpen] = useState(false)

  const stageLessonCount = rows.reduce(
    (total, row) => total + (instances.get(row.curriculumClassId)?.lessons.length ?? 0),
    0
  )
  const canSchedule = schedule.leadStageIds === null || schedule.leadStageIds.includes(stage.id)

  return (
    <Card withBorder shadow="none" padding={0} radius="md">
      <UnstyledButton w="100%" p="sm" px="md" onClick={onToggle}>
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon variant="light" radius="md" size={26}>
            <Text fz={12} fw={800}>
              {stage.position}
            </Text>
          </ThemeIcon>
          <Box style={{ minWidth: 0, flex: 1 }}>
            <Text fw={800} size="sm">
              {stage.name}
            </Text>
            {stage.description && (
              <Text size="xs" c="dimmed" lineClamp={1}>
                {stage.description}
              </Text>
            )}
          </Box>
          <Text size="xs" fw={700} c="dimmed" style={{ flexShrink: 0 }}>
            {rows.length} {rows.length === 1 ? 'CLASS' : 'CLASSES'}
            {' · '}
            {stageLessonCount} {stageLessonCount === 1 ? 'LESSON' : 'LESSONS'}
          </Text>
          <IconChevronDown
            size={14}
            style={{
              flexShrink: 0,
              transition: 'transform .15s',
              transform: open ? 'rotate(180deg)' : undefined,
            }}
          />
        </Group>
      </UnstyledButton>

      {open && (
        <Box bg="gray.0" p="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <Stack gap="sm">
            <Guard for="class.manage">
              <Card withBorder shadow="none" padding="sm" radius="md">
                <Group justify="space-between" wrap="nowrap" align="center">
                  <Box style={{ minWidth: 0 }}>
                    <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.1em">
                      Instructors
                    </Text>
                    <Text size="sm" mt={2} truncate>
                      {stageInstructorSummary(stage.instructors)}
                    </Text>
                  </Box>
                  <Button
                    type="button"
                    variant="light"
                    size="xs"
                    leftSection={<IconUsersGroup size={15} />}
                    onClick={() => setInstructorsOpen(true)}
                    style={{ flexShrink: 0 }}
                  >
                    Manage
                  </Button>
                </Group>
              </Card>
            </Guard>

            {!linked ? (
              <Text size="sm" c="dimmed">
                Link a curriculum to schedule classes
              </Text>
            ) : rows.length === 0 ? (
              <Text size="sm" c="dimmed">
                No classes in this stage yet.
              </Text>
            ) : (
              rows.map((row) => (
                <StageClassRow
                  key={row.curriculumClassId}
                  row={row}
                  levelId={levelId}
                  swimmingClass={instances.get(row.curriculumClassId)}
                  term={schedule.term}
                  canSchedule={canSchedule}
                />
              ))
            )}
          </Stack>
        </Box>
      )}

      <StageInstructorsModal
        opened={instructorsOpen}
        stageId={stage.id}
        stageName={stage.name}
        current={stage.instructors}
        instructorOptions={instructorOptions}
        pendingInstructorOptions={pendingInstructorOptions}
        onClose={() => setInstructorsOpen(false)}
      />
    </Card>
  )
}

function LevelCard({
  level,
  levelLessonCount,
  classes,
  stageRows,
  schedule,
  instructorOptions,
  pendingInstructorOptions,
}: {
  level: Data.Level
  // Lessons across every term: the Level's lesson cap is not per term.
  levelLessonCount: number
  classes: SwimmingClass[]
  stageRows: Record<number, LevelClassRow[]>
  schedule: ScheduleContext
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
}) {
  // The level page is for program managers; others see the name only.
  const canManagePrograms = useCan('program.manage')
  // Exclusive within the level: opening a stage closes its siblings.
  const [openStageId, setOpenStageId] = useState<number | null>(null)
  // The server sends only the selected term's live (not cancelled) instances.
  const instances = new Map(
    classes.map((swimmingClass) => [swimmingClass.curriculumClassId, swimmingClass])
  )

  return (
    <Card withBorder shadow="none" radius="md">
      <Group justify="space-between" align="flex-start" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          {canManagePrograms ? (
            <Anchor
              component={Link}
              href={urlFor('levels.show', { id: level.id })}
              fw={800}
              c="aqua.8"
            >
              {level.name}
            </Anchor>
          ) : (
            <Text fw={800} c="aqua.8">
              {level.name}
            </Text>
          )}
          <Badge variant="light" size="sm">
            {level.ageGroup}
          </Badge>
          <Badge variant="light" color="gray" size="sm">
            {level.audience === 'adult' ? 'Adults' : 'Children'}
          </Badge>
          {level.available ? (
            <Badge variant="light" color="green" size="sm">
              Available
            </Badge>
          ) : (
            <Badge variant="light" color="red" size="sm">
              Unavailable
            </Badge>
          )}
          <Badge variant="light" color="gray" size="sm">
            {level.code}
          </Badge>
        </Group>
      </Group>

      <Text size="sm" c="dimmed" mt="xs" maw="80ch">
        {level.description}
      </Text>
      <Text fw={800} mt="xs">
        {typeof level.capacity === 'number' && (
          <Text span size="sm" fw={600} c="dimmed">
            Capacity {level.capacity} ·{' '}
          </Text>
        )}
        {level.fee.formatted}
        {typeof level.classesCount === 'number' && (
          <Text span size="sm" fw={600} c="dimmed">
            {' '}
            · {levelLessonCount} of {level.classesCount} lessons generated
          </Text>
        )}
      </Text>

      <Stack gap="sm" mt="sm">
        <Group justify="space-between" align="center">
          <Group gap="xs">
            <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.05em">
              Stages
            </Text>
            <Badge variant="light" color="gray" size="xs">
              {level.stages.length}
            </Badge>
          </Group>
        </Group>

        <Text size="sm" c="dimmed">
          {level.curriculum && level.stageCount
            ? curriculumLinkLabel(
                level.curriculum.name,
                level.stageCount,
                level.curriculum.stageCount
              )
            : 'No curriculum yet'}
        </Text>

        {level.stages.length === 0 ? (
          <Text size="sm" c="dimmed">
            This level has no stages yet.
          </Text>
        ) : (
          level.stages.map((stage) => (
            <StageAccordion
              key={stage.id}
              stage={stage}
              levelId={level.id}
              linked={level.curriculum !== null && level.curriculum !== undefined}
              rows={stageRows[stage.id] ?? []}
              instances={instances}
              schedule={schedule}
              instructorOptions={instructorOptions}
              pendingInstructorOptions={pendingInstructorOptions}
              open={openStageId === stage.id}
              onToggle={() => setOpenStageId((current) => (current === stage.id ? null : stage.id))}
            />
          ))
        )}
      </Stack>
    </Card>
  )
}

function ProgramRows({
  program,
  levelLessonCounts,
  classes,
  levelClasses,
  schedule,
  instructorOptions,
  pendingInstructorOptions,
  expanded,
  onToggle,
}: {
  program: Data.Program
  levelLessonCounts: Record<number, number>
  classes: SwimmingClass[]
  levelClasses: LevelClasses
  schedule: ScheduleContext
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  expanded: boolean
  onToggle: () => void
}) {
  // The program page is for program managers; others see the name only.
  const canManagePrograms = useCan('program.manage')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const levels = program.levels ?? []

  // When this program opens (collapsing siblings above may shift the page),
  // bring its heading row back into view under the fixed app header. The
  // initially open program must not scroll on page load.
  const headerRef = useRef<HTMLDivElement>(null)
  const skippedInitial = useRef(false)

  useEffect(() => {
    if (!skippedInitial.current) {
      skippedInitial.current = true
      return
    }
    if (expanded) {
      headerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [expanded])

  return (
    <Box style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Box ref={headerRef} px="lg" py="lg" style={{ ...ROW_GRID, scrollMarginTop: 76 }}>
        <Group gap="md" align="flex-start" wrap="nowrap">
          <ActionIcon
            variant="default"
            aria-label={`Toggle ${program.name} levels`}
            onClick={onToggle}
            style={{
              transition: 'transform .15s',
              transform: expanded ? 'rotate(180deg)' : undefined,
            }}
          >
            <IconChevronDown size={16} />
          </ActionIcon>
          <div>
            <Group gap="xs">
              {canManagePrograms ? (
                <Anchor
                  component={Link}
                  href={urlFor('programs.show', { id: program.id })}
                  fw={800}
                  fz="lg"
                  c="inherit"
                >
                  {program.name}
                </Anchor>
              ) : (
                <Text fw={800} fz="lg">
                  {program.name}
                </Text>
              )}
              <Badge variant="light" color="gray" size="sm">
                {program.code}
              </Badge>
            </Group>
            <Text size="sm" c="dimmed" mt={4} maw="70ch">
              {program.description}
            </Text>
          </div>
        </Group>

        <Text fw={600} pt={4}>
          {levels.length}
        </Text>

        <div>
          <Guard for="program.manage">
            {program.isActive ? (
              <Badge variant="light" color="green" size="sm">
                Active
              </Badge>
            ) : (
              <Badge variant="light" color="yellow" size="sm">
                Draft
              </Badge>
            )}
          </Guard>
        </div>

        <Guard for="program.manage">
          <Group gap={4} justify="flex-end" wrap="nowrap">
            {!program.isActive && (
              <Form route="programs.update" routeParams={{ id: program.id }}>
                {({ processing }) => (
                  <>
                    <input type="hidden" name="intent" value="activate" />
                    <Button size="xs" color="green" type="submit" loading={processing}>
                      Activate
                    </Button>
                  </>
                )}
              </Form>
            )}
            <Tooltip label="Edit program">
              <ActionIcon
                variant="subtle"
                aria-label="Edit"
                onClick={() => router.visit(urlFor('programs.edit', { id: program.id }))}
              >
                <IconPencil size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Remove program">
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={`Remove ${program.name}`}
                onClick={() => {
                  setConfirmName('')
                  setDeleteOpen(true)
                }}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
            <Modal
              opened={deleteOpen}
              onClose={() => setDeleteOpen(false)}
              title={`Delete ${program.name}?`}
              centered
            >
              <Stack gap="sm">
                <Text size="sm">
                  This permanently deletes <b>{program.name}</b> — all of its levels, stages,
                  skills, and activities, and every class and lesson scheduled under it, across all
                  schools. This cannot be undone.
                </Text>
                <TextInput
                  label={`Type "${program.name}" to confirm`}
                  value={confirmName}
                  onChange={(event) => setConfirmName(event.currentTarget.value)}
                  data-autofocus
                />
                <Group justify="flex-end" gap="sm">
                  <Button type="button" variant="default" onClick={() => setDeleteOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    color="red"
                    disabled={confirmName.trim() !== program.name}
                    onClick={() =>
                      router.delete(urlFor('programs.destroy', { id: program.id }), {
                        data: { confirmName: confirmName.trim() },
                      })
                    }
                  >
                    Delete program
                  </Button>
                </Group>
              </Stack>
            </Modal>
          </Group>
        </Guard>
      </Box>

      {expanded && (
        <Box bg="gray.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <Group justify="space-between" align="center" pl={64} pr="lg" py="sm">
            <Group gap="xs">
              <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.05em">
                Levels
              </Text>
              <Badge variant="light" color="gray" size="xs">
                {levels.length}
              </Badge>
            </Group>
          </Group>
          {levels.length === 0 && (
            <Text size="sm" c="dimmed" pl={64} pb="md">
              This program has no levels yet.
            </Text>
          )}
          {levels.map((level) => (
            <Box key={level.id} ml={64} mr="lg" mb="md">
              <LevelCard
                level={level}
                levelLessonCount={levelLessonCounts[level.id] ?? 0}
                classes={classes.filter((swimmingClass) => swimmingClass.levelId === level.id)}
                stageRows={levelClasses[level.id] ?? {}}
                schedule={schedule}
                instructorOptions={instructorOptions}
                pendingInstructorOptions={pendingInstructorOptions}
              />
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}

export default function ProgramTable({
  programs,
  levelLessonCounts,
  classes,
  levelClasses,
  term,
  leadStageIds,
  instructorOptions,
  pendingInstructorOptions,
}: {
  programs: Data.Program[]
  levelLessonCounts: Record<number, number>
  classes: SwimmingClass[]
  levelClasses: LevelClasses
  term: Term | null
  leadStageIds: number[] | null
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
}) {
  const schedule: ScheduleContext = { term, leadStageIds }
  // Exclusive accordion: at most one program panel open, first one initially.
  const [openProgramId, setOpenProgramId] = useState<number | null>(programs[0]?.id ?? null)

  return (
    <Card padding={0}>
      <Box px="lg" py="md" style={ROW_GRID}>
        <Text fw={800} pl={46}>
          Program
        </Text>
        <Text fw={800}>Levels</Text>
        <Text fw={800}>Status</Text>
        <span />
      </Box>
      {programs.map((program) => (
        <ProgramRows
          key={program.id}
          program={program}
          levelLessonCounts={levelLessonCounts}
          classes={classes.filter((swimmingClass) => swimmingClass.level?.programId === program.id)}
          levelClasses={levelClasses}
          schedule={schedule}
          instructorOptions={instructorOptions}
          pendingInstructorOptions={pendingInstructorOptions}
          expanded={openProgramId === program.id}
          onToggle={() =>
            setOpenProgramId((current) => (current === program.id ? null : program.id))
          }
        />
      ))}
    </Card>
  )
}
