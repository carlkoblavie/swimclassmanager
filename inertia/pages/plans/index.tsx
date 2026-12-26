import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Link } from '@adonisjs/inertia/react'
import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Card,
  Container,
  Group,
  List,
  Modal,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'

type ProgramPlans = Data.Program.Variants['forPlans']
type LevelPlans = ProgramPlans['levels'][number]
type PlanRow = LevelPlans['plans'][number]

type PageProps = InertiaProps<{
  programs: ProgramPlans[]
}>

/** Whether the website sells this plan at the active school right now. */
function onWebsite(program: ProgramPlans, level: LevelPlans, plan: PlanRow): boolean {
  return program.isActive && level.availableAtSchool && plan.isActive && plan.availableAtSchool
}

function SaleState({
  program,
  level,
  plan,
}: {
  program: ProgramPlans
  level: LevelPlans
  plan: PlanRow
}) {
  if (!plan.isActive) {
    return (
      <Badge variant="light" color="gray">
        Inactive
      </Badge>
    )
  }
  return onWebsite(program, level, plan) ? (
    <Badge variant="light" color="green">
      On website
    </Badge>
  ) : (
    <Badge variant="light" color="red">
      Hidden
    </Badge>
  )
}

/** Asks before removing a plan; one that was bought is deactivated instead. */
function RemovePlan({ plan }: { plan: PlanRow }) {
  const [opened, setOpened] = useState(false)
  const [processing, setProcessing] = useState(false)

  return (
    <>
      <Tooltip label="Remove plan">
        <ActionIcon
          variant="default"
          aria-label={`Remove ${plan.name}`}
          onClick={() => setOpened(true)}
        >
          <IconTrash size={16} />
        </ActionIcon>
      </Tooltip>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Remove plan" centered>
        <Stack gap="md">
          <Text size="sm">
            Remove {plan.name}? A plan someone has bought is deactivated instead, so its history is
            kept.
          </Text>
          <Group justify="flex-end" gap="sm">
            <Button type="button" variant="default" onClick={() => setOpened(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              color="red"
              loading={processing}
              onClick={() =>
                router.delete(urlFor('plans.destroy', { id: plan.id }), {
                  onStart: () => setProcessing(true),
                  onFinish: () => {
                    setProcessing(false)
                    setOpened(false)
                  },
                })
              }
            >
              Remove plan
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}

function ProgramCard({ program }: { program: ProgramPlans }) {
  const levelsWithPlans = program.levels.filter((level) => level.plans.length > 0)

  return (
    <Card className="record-panel">
      <Stack gap="sm">
        <Group gap="xs">
          <Title order={2} fz="lg">
            {program.name}
          </Title>
          {!program.isActive && (
            <Badge variant="light" color="gray" size="sm">
              Draft program
            </Badge>
          )}
        </Group>
        <Table className="record-table" verticalSpacing="sm" horizontalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Plan</Table.Th>
              <Table.Th>Lessons per cycle</Table.Th>
              <Table.Th>Price</Table.Th>
              <Table.Th>This school</Table.Th>
              <Table.Th aria-label="Actions" />
            </Table.Tr>
          </Table.Thead>
          {levelsWithPlans.map((level) => (
            // A level sub-heading, so "Full"/"Half"/"Quarter" plan names
            // (unambiguous only alongside their level) read clearly without
            // a repeated "Cohort level" column on every row.
            <Table.Tbody key={level.id} data-testid="level-plan-group">
              <Table.Tr>
                <Table.Td colSpan={5} bg="gray.0">
                  <Title order={4} fz="xs" tt="uppercase" c="dimmed">
                    {level.name}
                  </Title>
                </Table.Td>
              </Table.Tr>
              {level.plans.map((plan) => (
                <Table.Tr key={plan.id}>
                  <Table.Td>
                    <Text fw={600} size="sm">
                      {plan.name}
                    </Text>
                    {!level.availableAtSchool && (
                      <Text size="xs" c="dimmed">
                        Its level is unavailable at this school
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td data-label="Lessons per cycle">
                    <Text size="sm">{plan.lessonsPerCycle} lessons</Text>
                  </Table.Td>
                  <Table.Td data-label="Price">
                    <Text size="sm">{plan.price.formatted}</Text>
                    {plan.hasSchoolPrice && (
                      <Text size="xs" c="dimmed">
                        This school&apos;s price
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td data-label="This school">
                    <SaleState program={program} level={level} plan={plan} />
                  </Table.Td>
                  <Table.Td>
                    <Group gap="xs" justify="flex-end" wrap="nowrap">
                      <Tooltip label="Edit plan">
                        <ActionIcon
                          component={Link}
                          href={urlFor('plans.edit', { id: plan.id })}
                          variant="default"
                          aria-label={`Edit ${plan.name}`}
                        >
                          <IconPencil size={16} />
                        </ActionIcon>
                      </Tooltip>
                      {plan.isActive && <RemovePlan plan={plan} />}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          ))}
        </Table>
      </Stack>
    </Card>
  )
}

export default function PlansIndex({ programs }: PageProps) {
  const withPlans = programs.filter((program) =>
    program.levels.some((level) => level.plans.length > 0)
  )
  // Levels nobody can buy: no active plan, so the website does not sell them.
  const unsold = programs.flatMap((program) =>
    program.levels
      .filter((level) => !level.plans.some((plan) => plan.isActive))
      .map((level) => ({ program, level }))
  )

  return (
    <Container size="lg" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={1}>Plans</Title>
            <Text c="dimmed" size="sm">
              Everything the website sells: a price for a number of lessons in a cohort Level.
            </Text>
          </div>
          <Button
            component={Link}
            href={urlFor('plans.create')}
            leftSection={<IconPlus size={16} />}
          >
            Add plan
          </Button>
        </Group>

        {withPlans.length === 0 && (
          <Card>
            <Text c="dimmed" size="sm">
              No plans yet. Add one to start selling a Level on the website.
            </Text>
          </Card>
        )}

        {withPlans.map((program) => (
          <ProgramCard key={program.id} program={program} />
        ))}

        {unsold.length > 0 && (
          <Card bg="gray.0" shadow="none">
            <Stack gap="xs">
              <Title order={2} fz="md">
                Not on the website
              </Title>
              <Text c="dimmed" size="sm">
                These Levels have no active plan, so the website does not sell them.
              </Text>
              <List size="sm" spacing={4}>
                {unsold.map(({ program, level }) => (
                  <List.Item key={level.id}>
                    {program.name} · {level.name} —{' '}
                    <Anchor
                      component={Link}
                      href={urlFor('plans.create', {}, { qs: { levelId: level.id } })}
                      size="sm"
                    >
                      add a plan
                    </Anchor>
                  </List.Item>
                ))}
              </List>
            </Stack>
          </Card>
        )}
      </Stack>
    </Container>
  )
}
