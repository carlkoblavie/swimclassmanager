import { useState, type ReactNode } from 'react'
import { Link } from '@inertiajs/react'
import {
  Anchor,
  Box,
  Breadcrumbs,
  Button,
  Collapse,
  Container,
  Group,
  Paper,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconChevronDown, IconListTree, IconPlus } from '@tabler/icons-react'
import { urlFor } from '~/client'
import NewCurriculumModal from '~/components/curriculum/new_curriculum_modal'

export type CurriculumTreeNode = {
  id: number
  name: string
  stageCount: number
  classCount: number
  stages: {
    id: number
    num: number
    name: string
    classCount: number
    classes: { placementId: number; code: string; name: string; lessonCount: number }[]
  }[]
}

export type CurriculumShellProps = {
  tree: CurriculumTreeNode[]
  selected: { curriculumId?: number; stageId?: number; placementId?: number }
  breadcrumbs: { label: string; href?: string }[]
  children: ReactNode
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

function TreePanel({
  tree,
  selected,
  onNew,
}: Pick<CurriculumShellProps, 'tree' | 'selected'> & { onNew: () => void }) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Group justify="space-between" mb="xs">
        <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
          Curricula
        </Text>
        <Button
          size="compact-xs"
          variant="light"
          leftSection={<IconPlus size={12} />}
          onClick={onNew}
        >
          New
        </Button>
      </Group>
      <Stack gap={2}>
        {tree.map((node) => {
          const active = node.id === selected.curriculumId
          return (
            <Box key={node.id}>
              <UnstyledButton
                component={Link}
                href={urlFor('curricula.show', { id: node.id })}
                w="100%"
                p="xs"
                bg={active ? 'blue.0' : undefined}
                style={{ borderRadius: 'var(--mantine-radius-md)' }}
              >
                <Text size="sm" fw={700} truncate>
                  {node.name}
                </Text>
                <Text size="xs" c="dimmed">
                  {`${plural(node.stageCount, 'stage', 'stages')} · ${plural(node.classCount, 'class', 'classes')}`}
                </Text>
              </UnstyledButton>
              {active && node.stages.length > 0 && (
                <Stack gap={2} pl="md" py={4}>
                  {node.stages.map((stage) => (
                    <Box key={stage.id}>
                      <Text size="xs" fw={700}>
                        {stage.num}. {stage.name}
                      </Text>
                      {stage.classes.map((entry) => (
                        <Text key={entry.placementId} size="xs" c="dimmed" pl="sm">
                          {entry.code} {entry.name}
                        </Text>
                      ))}
                    </Box>
                  ))}
                </Stack>
              )}
            </Box>
          )
        })}
      </Stack>
    </Paper>
  )
}

/**
 * Two-column layout for every curriculum page: the curricula tree on the left,
 * the page content on the right. Under the `sm` breakpoint the tree collapses
 * behind a "Browse curricula" button.
 */
export default function CurriculumShell({
  tree,
  selected,
  breadcrumbs,
  children,
}: CurriculumShellProps) {
  const wide = useMediaQuery('(min-width: 48em)', true)
  const [browsing, setBrowsing] = useState(false)
  const [creating, setCreating] = useState(false)

  const panel = <TreePanel tree={tree} selected={selected} onNew={() => setCreating(true)} />

  return (
    <Container size="xl" py="xl">
      <Stack gap="md">
        <Breadcrumbs>
          {breadcrumbs.map((crumb) =>
            crumb.href ? (
              <Anchor key={crumb.label} component={Link} href={crumb.href} size="sm">
                {crumb.label}
              </Anchor>
            ) : (
              <Text key={crumb.label} size="sm" fw={700}>
                {crumb.label}
              </Text>
            )
          )}
        </Breadcrumbs>

        {!wide && (
          <Box>
            <Button
              variant="default"
              leftSection={<IconListTree size={16} />}
              rightSection={<IconChevronDown size={14} />}
              onClick={() => setBrowsing((open) => !open)}
            >
              Browse curricula
            </Button>
            <Collapse expanded={browsing} mt="xs">
              {panel}
            </Collapse>
          </Box>
        )}

        <Group align="flex-start" gap="lg" wrap="nowrap">
          {wide && (
            <Box w={280} style={{ flexShrink: 0 }}>
              {panel}
            </Box>
          )}
          <Box style={{ flex: 1, minWidth: 0 }}>{children}</Box>
        </Group>
      </Stack>

      <NewCurriculumModal opened={creating} onClose={() => setCreating(false)} />
    </Container>
  )
}
