import { useState } from 'react'
import { Anchor, Button, Card, Group, NativeSelect, Stack, Text } from '@mantine/core'
import { Form, Link } from '@adonisjs/inertia/react'
import { urlFor } from '~/client'
import { Guard } from '~/utils/permissions'
import CurriculumStageChecklist, { StageChangeNotes } from '~/components/curriculum_stage_checklist'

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

export type LevelCurriculumOption = {
  id: number
  name: string
  stageCount: number
  stages: { position: number; name: string }[]
}

type Props = {
  levelId: number
  link: LevelCurriculumLink
  options: LevelCurriculumOption[]
  currentStages: { name: string; position: number }[]
}

export default function LevelCurriculumPanel({ levelId, link, options, currentStages }: Props) {
  const [curriculumId, setCurriculumId] = useState(link.curriculumId?.toString() ?? '')
  const [stageCount, setStageCount] = useState(link.stageCount ?? 0)

  const [stageError, setStageError] = useState<string | null>(null)
  // The controller includes the linked curriculum even if it is no longer published.
  const chosen = options.find((option) => option.id.toString() === curriculumId)

  return (
    <Stack gap="md">
      <Guard for="program.manage">
        <Card withBorder shadow="none" padding="md">
          <Form route="level_curricula.update" routeParams={{ id: levelId }}>
            {({ processing }) => (
              <Stack gap="md" align="flex-start">
                <Group align="flex-start" gap="xl" wrap="wrap">
                  <NativeSelect
                    label="Curriculum"
                    name="curriculumId"
                    value={curriculumId}
                    onChange={(event) => {
                      setCurriculumId(event.currentTarget.value)
                      setStageCount(0)
                    }}
                    data={[
                      { value: '', label: 'No curriculum' },
                      ...options.map((option) => ({
                        value: option.id.toString(),
                        label: option.name,
                      })),
                    ]}
                  />
                  {chosen && (
                    <>
                      <CurriculumStageChecklist
                        stages={chosen.stages}
                        value={stageCount}
                        onChange={(count) => {
                          setStageCount(count)
                          setStageError(null)
                        }}
                      />
                      <input type="hidden" name="stageCount" value={stageCount || ''} />
                    </>
                  )}
                </Group>
                {chosen && (
                  <StageChangeNotes
                    current={currentStages}
                    curriculumStages={chosen.stages}
                    count={stageCount}
                  />
                )}
                {stageError && (
                  <Text c="red" size="sm">
                    {stageError}
                  </Text>
                )}
                <Button
                  type="submit"
                  loading={processing}
                  onClick={(event) => {
                    if (chosen && stageCount < 1) {
                      event.preventDefault()
                      setStageError('Choose at least stage 1')
                    }
                  }}
                >
                  Save curriculum
                </Button>
              </Stack>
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
