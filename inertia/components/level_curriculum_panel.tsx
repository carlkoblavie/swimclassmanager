import { useState } from 'react'
import { Anchor, Button, Card, Group, NativeSelect, Stack, Text } from '@mantine/core'
import { Form, Link } from '@adonisjs/inertia/react'
import { urlFor } from '~/client'
import { Guard } from '~/utils/permissions'

export type LevelCurriculumLink = {
  curriculumId: number | null
  stageCount: number | null
  curriculumName: string | null
  stages: {
    num: number
    name: string
    classes: { code: string; name: string; skillCount: number }[]
  }[]
}

export type LevelCurriculumOption = { id: number; name: string; stageCount: number }

type Props = {
  levelId: number
  link: LevelCurriculumLink
  options: LevelCurriculumOption[]
}

export default function LevelCurriculumPanel({ levelId, link, options }: Props) {
  const [curriculumId, setCurriculumId] = useState(link.curriculumId?.toString() ?? '')
  const [stageCount, setStageCount] = useState(link.stageCount?.toString() ?? '')

  // A linked curriculum that is no longer published still has to appear in the picker.
  const choices =
    link.curriculumId && !options.some((option) => option.id === link.curriculumId)
      ? [
          ...options,
          {
            id: link.curriculumId,
            name: link.curriculumName ?? 'Curriculum',
            stageCount: link.stageCount ?? 1,
          },
        ]
      : options
  const chosen = choices.find((option) => option.id.toString() === curriculumId)

  return (
    <Stack gap="md">
      <Guard for="program.manage">
        <Card withBorder shadow="none" padding="md">
          <Form route="level_curricula.update" routeParams={{ id: levelId }}>
            {({ processing }) => (
              <Group align="flex-end" gap="md" wrap="wrap">
                <NativeSelect
                  label="Curriculum"
                  name="curriculumId"
                  value={curriculumId}
                  onChange={(event) => {
                    setCurriculumId(event.currentTarget.value)
                    setStageCount('')
                  }}
                  data={[
                    { value: '', label: 'No curriculum' },
                    ...choices.map((option) => ({
                      value: option.id.toString(),
                      label: option.name,
                    })),
                  ]}
                />
                {chosen && (
                  <NativeSelect
                    label="Stages covered"
                    name="stageCount"
                    value={stageCount}
                    onChange={(event) => setStageCount(event.currentTarget.value)}
                    data={[
                      { value: '', label: 'Choose' },
                      ...Array.from({ length: chosen.stageCount }, (_, index) => ({
                        value: (index + 1).toString(),
                        label: index === 0 ? '1 stage' : `${index + 1} stages`,
                      })),
                    ]}
                  />
                )}
                <Button type="submit" loading={processing}>
                  Save curriculum
                </Button>
              </Group>
            )}
          </Form>
        </Card>
      </Guard>

      {link.curriculumId && (
        <Stack gap="sm">
          <Group justify="space-between">
            <Text size="xs" tt="uppercase" c="dimmed" fw={700}>
              Stages from {link.curriculumName}
            </Text>
            <Guard for="program.manage">
              <Anchor
                component={Link}
                href={urlFor('curricula.show', { id: link.curriculumId })}
                size="sm"
              >
                Edit in Curriculum
              </Anchor>
            </Guard>
          </Group>
          {link.stages.map((stage) => (
            <Card key={stage.num} withBorder shadow="none" padding="md">
              <Text fw={700}>
                {stage.num}. {stage.name}
              </Text>
              {stage.classes.length === 0 ? (
                <Text size="sm" c="dimmed">
                  No classes in this stage yet.
                </Text>
              ) : (
                <Stack gap={4} mt="xs">
                  {stage.classes.map((entry) => (
                    <Group key={entry.code} justify="space-between" wrap="nowrap">
                      <Text size="sm">
                        {entry.code} {entry.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {entry.skillCount} {entry.skillCount === 1 ? 'skill' : 'skills'}
                      </Text>
                    </Group>
                  ))}
                </Stack>
              )}
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  )
}
