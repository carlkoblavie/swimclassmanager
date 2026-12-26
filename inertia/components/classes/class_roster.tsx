import { useState } from 'react'
import { Card, Group, Select, Stack, Table, Text, Title } from '@mantine/core'
import PlanUsage from '~/components/plans/plan_usage'
import type { ClassRoster as Roster } from '~/types'

const ALL_PLANS = 'all'

/** The class's children in the cycle with their plan usage and warnings, filtered by plan. */
export default function ClassRoster({ roster }: { roster: Roster }) {
  const [planFilter, setPlanFilter] = useState<string>(ALL_PLANS)

  const planNames = [
    ...new Set(roster.children.flatMap((child) => (child.plan ? [child.plan.name] : []))),
  ].sort()
  const shown = roster.children.filter(
    (child) => planFilter === ALL_PLANS || child.plan?.name === planFilter
  )
  return (
    <Card className="record-panel" padding="lg">
      <Stack gap="md">
        <Group justify="space-between" align="center">
          <div>
            <Title order={2} fz="lg">
              Children
            </Title>
            <Text size="sm" c="dimmed">
              {roster.termName} · every scheduled lesson counts, attended or missed
            </Text>
          </div>
          {planNames.length > 0 && (
            <Select
              aria-label="Plan"
              w={180}
              value={planFilter}
              onChange={(value) => setPlanFilter(value ?? ALL_PLANS)}
              data={[
                { value: ALL_PLANS, label: 'All plans' },
                ...planNames.map((name) => ({ value: name, label: `Plan: ${name}` })),
              ]}
              allowDeselect={false}
            />
          )}
        </Group>

        {shown.length === 0 ? (
          <Text size="sm" c="dimmed">
            {roster.children.length === 0
              ? 'No children on this class in this cycle yet.'
              : 'No children on this plan.'}
          </Text>
        ) : (
          <Table className="record-table" verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Child</Table.Th>
                <Table.Th>Plan</Table.Th>
                <Table.Th>Lessons</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((child) => (
                <Table.Tr key={child.enrollmentId}>
                  <Table.Td>
                    <Text size="sm" fw={600}>
                      {child.name}
                    </Text>
                  </Table.Td>
                  <Table.Td data-label="Plan">
                    <Text size="sm">{child.plan?.name ?? '—'}</Text>
                  </Table.Td>
                  <Table.Td data-label="Lessons">
                    <PlanUsage usage={child.plan} warnings={child.warnings} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Card>
  )
}
