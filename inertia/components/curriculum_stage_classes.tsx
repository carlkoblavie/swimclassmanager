import { Group, Stack, Text } from '@mantine/core'

export type CurriculumStageClass = { code: string; name: string; skillCount: number }

type Props = {
  curriculumName: string | null
  classes: CurriculumStageClass[]
}

export default function CurriculumStageClasses({ curriculumName, classes }: Props) {
  return (
    <Stack gap={4}>
      <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.1em">
        Curriculum classes
      </Text>
      {classes.length === 0 ? (
        <Text size="sm" c="dimmed">
          No classes in this stage of {curriculumName} yet.
        </Text>
      ) : (
        classes.map((entry) => (
          <Group key={entry.code} justify="space-between" wrap="nowrap">
            <Text size="sm">
              {entry.code} {entry.name}
            </Text>
            <Text size="xs" c="dimmed">
              {entry.skillCount} {entry.skillCount === 1 ? 'skill' : 'skills'}
            </Text>
          </Group>
        ))
      )}
    </Stack>
  )
}
