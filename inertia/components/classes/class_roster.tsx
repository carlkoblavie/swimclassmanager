import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Button, Card, Group, Select, Stack, Table, Text, Title } from '@mantine/core'
import { urlFor } from '~/client'
import { Guard } from '~/utils/permissions'
import PlanUsage from '~/components/plans/plan_usage'
import type { ClassRoster as Roster } from '~/types'

type Lesson = { id: number; date: { raw: string; formatted: string } }

const ALL_PLANS = 'all'

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

/**
 * The class's children in the cycle with their plan usage and warnings, filtered by plan, and
 * (with enrolment.place) scheduling a child onto a weekly slot or a single lesson. The server
 * refuses anything past the child's plan.
 */
export default function ClassRoster({
  classId,
  roster,
  lessons,
}: {
  classId: number
  roster: Roster
  lessons: Lesson[]
}) {
  const [planFilter, setPlanFilter] = useState<string>(ALL_PLANS)
  const [childId, setChildId] = useState<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const planNames = [
    ...new Set(roster.children.flatMap((child) => (child.plan ? [child.plan.name] : []))),
  ].sort()
  const shown = roster.children.filter(
    (child) => planFilter === ALL_PLANS || child.plan?.name === planFilter
  )
  const childOptions = [
    ...roster.children.map((child) => ({ value: String(child.enrollmentId), label: child.name })),
    ...roster.others.map((child) => ({
      value: String(child.enrollmentId),
      label: child.planName ? `${child.name} (${child.planName})` : child.name,
    })),
  ]
  const upcoming = lessons.filter((lesson) => lesson.date.raw >= todayIso())
  const targetOptions = [
    {
      group: 'Every week',
      items: roster.slots.map((slot, index) => ({
        value: `slot:${index}`,
        label: `${slot.label} (${slot.upcoming} ${slot.upcoming === 1 ? 'lesson' : 'lessons'})`,
      })),
    },
    {
      group: 'One lesson',
      items: upcoming.map((lesson) => ({
        value: `lesson:${lesson.id}`,
        label: lesson.date.formatted,
      })),
    },
  ].filter((group) => group.items.length > 0)

  const schedule = () => {
    if (!childId || !target) {
      return
    }
    const [kind, id] = target.split(':')
    const options = {
      preserveScroll: true,
      onSuccess: () => setTarget(null),
      onFinish: () => setSaving(false),
    }
    setSaving(true)
    if (kind === 'slot') {
      const slot = roster.slots[Number(id)]
      router.post(
        urlFor('lesson_bookings.store_slot', { id: classId }),
        {
          enrollmentId: Number(childId),
          termId: roster.termId,
          weekday: slot.weekday,
          startTime: slot.startTime,
        },
        options
      )
    } else {
      router.post(
        urlFor('lesson_bookings.store', { id: Number(id) }),
        { enrollmentId: Number(childId) },
        options
      )
    }
  }

  return (
    <Card padding="lg">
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
          <Table verticalSpacing="sm">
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
                  <Table.Td>
                    <Text size="sm">{child.plan?.name ?? '—'}</Text>
                  </Table.Td>
                  <Table.Td>
                    <PlanUsage usage={child.plan} warnings={child.warnings} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}

        <Guard for="enrolment.place">
          {childOptions.length > 0 && targetOptions.length > 0 && (
            <Group align="flex-end" gap="sm" wrap="wrap">
              <Select
                label="Schedule a child"
                placeholder="Child"
                w={220}
                searchable
                value={childId}
                onChange={setChildId}
                data={childOptions}
              />
              <Select
                label="Onto"
                placeholder="A weekly slot or one lesson"
                w={280}
                value={target}
                onChange={setTarget}
                data={targetOptions}
              />
              <Button onClick={schedule} loading={saving} disabled={!childId || !target}>
                Schedule
              </Button>
            </Group>
          )}
        </Guard>
      </Stack>
    </Card>
  )
}
