import type { ReactNode } from 'react'
import { Box, Button, Drawer, Group, Stack, Text, Title } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconAdjustmentsHorizontal, IconChevronDown, IconPlus } from '@tabler/icons-react'

export default function BankSidebar({
  item,
  summary,
  selection,
  opened,
  onToggle,
  onCreate,
  children,
}: {
  item: 'skill' | 'activity'
  summary: string
  selection: string
  opened: boolean
  onToggle: () => void
  onCreate: () => void
  children: ReactNode
}) {
  const compact = useMediaQuery('(width < 62em)', false, { getInitialValueInEffect: false })
  const heading = (
    <div>
      <Title order={1} fz="h2">
        {item === 'skill' ? 'Skills bank' : 'Activity bank'}
      </Title>
      <Text c="dimmed" size="sm">
        {summary}
      </Text>
    </div>
  )
  const note = (
    <Text c="dimmed" size="xs" mt={4}>
      Shared across all locations in your organisation.
    </Text>
  )

  if (!compact) {
    return (
      <Box
        w={300}
        bg="white"
        p="lg"
        style={{ borderRight: '1px solid var(--mantine-color-gray-2)' }}
      >
        <Stack gap="md">
          <div>
            {heading}
            {note}
          </div>
          {children}
        </Stack>
      </Box>
    )
  }
  return (
    <Stack gap="md" mb="sm">
      <Group justify="space-between" gap="xs">
        {heading}
        <Button h={44} px="sm" leftSection={<IconPlus size={18} />} onClick={onCreate}>
          New {item}
        </Button>
      </Group>
      <Button
        variant="default"
        h={44}
        justify="space-between"
        leftSection={<IconAdjustmentsHorizontal size={18} />}
        rightSection={<IconChevronDown size={16} />}
        aria-haspopup="dialog"
        aria-expanded={opened}
        onClick={onToggle}
      >
        <Text span truncate fw={600} size="sm">
          {selection}
        </Text>
      </Button>
      <Drawer
        opened={opened}
        onClose={onToggle}
        keepMounted
        position="right"
        size="sm"
        title={item === 'skill' ? 'Skill families' : 'Categories and tags'}
        closeButtonProps={{ 'aria-label': 'Close filters' }}
      >
        <Stack className="bank-filters" gap="md">
          {children}
          {note}
        </Stack>
      </Drawer>
    </Stack>
  )
}
