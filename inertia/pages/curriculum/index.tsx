import { useState } from 'react'
import { Button, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconPlus, IconStairs } from '@tabler/icons-react'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import NewCurriculumModal from '~/components/curriculum/new_curriculum_modal'

type PageProps = InertiaProps<{ tree: CurriculumTreeNode[] }>

export default function CurriculumIndex({ tree }: PageProps) {
  const [creating, setCreating] = useState(false)

  return (
    <CurriculumShell tree={tree} selected={{}} breadcrumbs={[{ label: 'Curriculum' }]}>
      <Paper withBorder radius="md" p="xl">
        <Stack align="center" gap="sm" py="xl" ta="center">
          <ThemeIcon variant="light" size={56} radius="xl">
            <IconStairs size={28} stroke={1.6} />
          </ThemeIcon>
          <Title order={2}>No curricula yet</Title>
          <Text c="dimmed" maw={420}>
            A curriculum is an ordered ladder of stages, each made of classes from your library.
            Start with your first one.
          </Text>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
            New curriculum
          </Button>
        </Stack>
      </Paper>
      <NewCurriculumModal opened={creating} onClose={() => setCreating(false)} />
    </CurriculumShell>
  )
}
