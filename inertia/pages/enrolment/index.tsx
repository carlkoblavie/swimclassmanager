import { Link } from '@adonisjs/inertia/react'
import { usePage } from '@inertiajs/react'
import {
  ActionIcon,
  Anchor,
  Avatar,
  Badge,
  Box,
  Card,
  Container,
  Group,
  Menu,
  NativeSelect,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import {
  IconDots,
  IconPlayerPause,
  IconPlayerPlay,
  IconSearch,
  IconStairs,
  IconUserMinus,
} from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import type { InertiaProps, PlanUsageSummary, PlanWarning } from '~/types'
import PlanUsage from '~/components/plans/plan_usage'
import { useCan } from '~/utils/permissions'
import {
  AssignStagesDrawer,
  PauseModal,
  ResumeModal,
  WithdrawModal,
  type AssignedStage,
  type CatalogProgram,
} from '~/components/enrolment/learner_placement'

type Learner = {
  id: number
  enrollmentId: number
  name: string
  initials: string
  // Null when the date of birth isn't known yet.
  age: number | null
  guardianName: string
  signupLevel: { id: number; name: string }
  plan: {
    name: string
    price: string
    usage: Omit<PlanUsageSummary, 'name'> | null
    warnings: PlanWarning[]
  } | null
  stages: AssignedStage[]
  // Set while the enrolment is paused.
  paused: { reason: string | null; resumeOn: string | null } | null
}

type PageProps = InertiaProps<{
  schoolName: string
  swimYear: { id: number; name: string } | null
  catalog: CatalogProgram[]
  learners: Learner[]
}>

/** "12 Jan" from an ISO date. */
function formatDay(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

type Progress = 'unassigned' | 'assigned'

function learnerProgress(learner: Learner): Progress {
  return learner.stages.length === 0 ? 'unassigned' : 'assigned'
}

function StageBadges({ stages }: { stages: AssignedStage[] }) {
  if (stages.length === 0) {
    return (
      <Text size="xs" c="dimmed">
        No stages assigned
      </Text>
    )
  }
  const levelName = stages[0].levelName
  return (
    <Group gap={6} wrap="wrap" align="center">
      {levelName && (
        <Text size="xs" fw={600} c="gray.7">
          {levelName}:
        </Text>
      )}
      {stages.map((stage) => (
        <Badge key={stage.levelStageId} color="aqua" variant="light" radius="sm" size="sm">
          {stage.name}
        </Badge>
      ))}
    </Group>
  )
}

export default function EnrolmentIndex({ swimYear, catalog, learners }: PageProps) {
  const [search, setSearch] = useState('')
  const [levelFilter, setLevelFilter] = useState('all')
  const [tab, setTab] = useState<'all' | Progress>('all')
  const [assignLearner, setAssignLearner] = useState<Learner | null>(null)
  const [withdrawing, setWithdrawing] = useState<Learner | null>(null)
  const [pausing, setPausing] = useState<Learner | null>(null)
  const [resuming, setResuming] = useState<Learner | null>(null)
  const canPause = useCan('enrolment.pause')
  // Withdrawing offboards the learner, so it's admin-only.
  const canWithdraw = useCan('learner.offboard')
  const canPlace = useCan('enrolment.place')
  // Stages are assigned once; only administrators can reassign them to fix a mistake.
  const isAdmin = usePage<{ activeRole?: string }>().props.activeRole === 'Administrator'

  const levelOptions = useMemo(
    () => [...new Set(learners.map((learner) => learner.signupLevel.name))].sort(),
    [learners]
  )

  const counts = useMemo(() => {
    const c = { all: learners.length, unassigned: 0, assigned: 0 }
    for (const learner of learners) {
      c[learnerProgress(learner)] += 1
    }
    return c
  }, [learners])

  const visible = useMemo(
    () =>
      learners.filter((learner) => {
        if (levelFilter !== 'all' && learner.signupLevel.name !== levelFilter) {
          return false
        }
        if (tab !== 'all' && learnerProgress(learner) !== tab) {
          return false
        }
        const q = search.trim().toLowerCase()
        if (q && !`${learner.name} ${learner.guardianName}`.toLowerCase().includes(q)) {
          return false
        }
        return true
      }),
    [learners, levelFilter, tab, search]
  )

  return (
    <Container className="record-panel" size="lg" py="xl">
      <Stack gap="lg">
        <Box>
          <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.16em">
            Enrolment
          </Text>
          <Title order={1}>Learners</Title>
          <Text c="dimmed" size="lg">
            Assign learners to stages and progress them through a level.
            {swimYear ? ` · ${swimYear.name}` : ''}
          </Text>
        </Box>

        {learners.length === 0 ? (
          <Box p="lg" style={{ border: '1px solid var(--mantine-color-gray-2)', borderRadius: 12 }}>
            <Text fw={700}>No signups yet.</Text>
            <Text c="dimmed" size="sm">
              Learners appear here once they’ve registered.
            </Text>
          </Box>
        ) : (
          <>
            <Group justify="space-between" align="center" wrap="wrap" gap="md">
              <Tabs
                value={tab}
                onChange={(value) => setTab((value as typeof tab) ?? 'all')}
                variant="pills"
              >
                <Tabs.List bg="gray.1" p={4} style={{ borderRadius: 14 }}>
                  <Tabs.Tab value="all">All ({counts.all})</Tabs.Tab>
                  <Tabs.Tab value="unassigned">Not assigned ({counts.unassigned})</Tabs.Tab>
                  <Tabs.Tab value="assigned">Assigned ({counts.assigned})</Tabs.Tab>
                </Tabs.List>
              </Tabs>
              <Group gap="sm" wrap="wrap" maw="100%">
                <TextInput
                  leftSection={<IconSearch size={16} />}
                  placeholder="Search learner or guardian"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  w={{ base: '100%', sm: 260 }}
                />
                <NativeSelect
                  aria-label="Filter by level"
                  maw="100%"
                  value={levelFilter}
                  onChange={(event) => setLevelFilter(event.currentTarget.value)}
                  data={[
                    { value: 'all', label: 'All levels' },
                    ...levelOptions.map((name) => ({ value: name, label: name })),
                  ]}
                />
              </Group>
            </Group>

            <Card withBorder radius="md" padding={0}>
              <Stack gap={0}>
                {visible.length === 0 ? (
                  <Text c="dimmed" size="sm" p="lg">
                    No learners match these filters.
                  </Text>
                ) : (
                  visible.map((learner) => (
                    <Group
                      key={learner.enrollmentId}
                      justify="space-between"
                      className="learner-row list-row"
                      align="center"
                      gap="md"
                    >
                      <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                        <Avatar radius="xl" color="aqua" size="md">
                          {learner.initials}
                        </Avatar>
                        <Box style={{ minWidth: 0 }}>
                          <Anchor
                            component={Link}
                            route="learners.show"
                            routeParams={{ id: learner.id }}
                            fw={700}
                            fz={15}
                            c="dark"
                            underline="hover"
                            style={{ display: 'block' }}
                          >
                            {learner.name}
                          </Anchor>
                          <Text size="xs" c="dimmed">
                            {learner.signupLevel.name}
                            {learner.plan
                              ? ` · ${learner.plan.name} · ${learner.plan.price}`
                              : ''}{' '}
                            · {learner.age === null ? 'age unknown' : `age ${learner.age}`} ·{' '}
                            {learner.guardianName}
                          </Text>
                          {learner.paused && (
                            <Text size="xs" fw={600} c="orange.8">
                              Paused
                              {learner.paused.resumeOn
                                ? ` · back ${formatDay(learner.paused.resumeOn)}`
                                : ''}
                              {learner.paused.reason ? ` · ${learner.paused.reason}` : ''}
                            </Text>
                          )}
                          {learner.plan?.usage && (
                            <PlanUsage
                              usage={{ name: learner.plan.name, ...learner.plan.usage }}
                              warnings={learner.plan.warnings}
                            />
                          )}
                        </Box>
                      </Group>

                      <Box style={{ flex: 1, minWidth: 0 }}>
                        <StageBadges stages={learner.stages} />
                      </Box>

                      {((canPlace && (learner.stages.length === 0 || isAdmin)) ||
                        canPause ||
                        canWithdraw) && (
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`More actions for ${learner.name}`}
                            >
                              <IconDots size={18} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            {canPlace && (learner.stages.length === 0 || isAdmin) && (
                              <Menu.Item
                                leftSection={<IconStairs size={16} />}
                                onClick={() => setAssignLearner(learner)}
                              >
                                {learner.stages.length > 0 ? 'Reassign stages' : 'Assign stages'}
                              </Menu.Item>
                            )}
                            {canPause &&
                              (learner.paused ? (
                                <Menu.Item
                                  leftSection={<IconPlayerPlay size={16} />}
                                  onClick={() => setResuming(learner)}
                                >
                                  Resume enrolment
                                </Menu.Item>
                              ) : (
                                <Menu.Item
                                  leftSection={<IconPlayerPause size={16} />}
                                  onClick={() => setPausing(learner)}
                                >
                                  Pause enrolment
                                </Menu.Item>
                              ))}
                            {((canPlace && (learner.stages.length === 0 || isAdmin)) || canPause) &&
                              canWithdraw && <Menu.Divider />}
                            {canWithdraw && (
                              <Menu.Item
                                color="red"
                                leftSection={<IconUserMinus size={16} />}
                                onClick={() => setWithdrawing(learner)}
                              >
                                Withdraw learner
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      )}
                    </Group>
                  ))
                )}
              </Stack>
            </Card>
          </>
        )}
      </Stack>

      <AssignStagesDrawer
        learner={assignLearner}
        catalog={catalog}
        opened={Boolean(assignLearner)}
        onClose={() => setAssignLearner(null)}
      />
      <WithdrawModal learner={withdrawing} onClose={() => setWithdrawing(null)} />
      <PauseModal learner={pausing} onClose={() => setPausing(null)} />
      <ResumeModal learner={resuming} onClose={() => setResuming(null)} />
    </Container>
  )
}
