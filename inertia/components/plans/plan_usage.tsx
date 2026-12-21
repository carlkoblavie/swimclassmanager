import { Badge, Group, Text } from '@mantine/core'
import type { PlanUsageSummary, PlanWarning } from '~/types'

/** "14 / 30 · 2 missed · 16 left" */
export function usageLine(usage: PlanUsageSummary): string {
  return `${usage.used} / ${usage.allowed} · ${usage.missed} missed · ${usage.left} left`
}

const WARNING_PILLS: Record<
  PlanWarning,
  { label: (usage: PlanUsageSummary | null) => string; color: string }
> = {
  low: { label: (usage) => `${usage?.left ?? 0} left`, color: 'yellow' },
  used_up: { label: () => 'Allowance used up', color: 'red' },
  no_plan: { label: () => 'No plan this cycle', color: 'gray' },
  no_next_plan: { label: () => 'No plan for next cycle', color: 'orange' },
}

/** A plan's usage line and its warning pills. */
export default function PlanUsage({
  usage,
  warnings,
}: {
  usage: PlanUsageSummary | null
  warnings: PlanWarning[]
}) {
  return (
    <Group gap="xs" wrap="wrap">
      {usage && <Text size="sm">{usageLine(usage)}</Text>}
      {warnings.map((warning) => (
        <Badge key={warning} variant="light" color={WARNING_PILLS[warning].color} size="sm">
          {WARNING_PILLS[warning].label(usage)}
        </Badge>
      ))}
    </Group>
  )
}
