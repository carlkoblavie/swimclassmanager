import { useState } from 'react'
import { Button, Card, Group, NativeSelect, Stack, Text } from '@mantine/core'
import { Form } from '@adonisjs/inertia/react'
import { Guard } from '~/utils/permissions'
import CurriculumStageChecklist, { StageChangeNotes } from '~/components/curriculum_stage_checklist'

export type LevelCurriculumLink = {
  curriculumId: number | null
  stageCount: number | null
  curriculumName: string | null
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
  // The Programs page term to return to after saving.
  termId?: number | null
}

export default function LevelCurriculumPanel({
  levelId,
  link,
  options,
  currentStages,
  termId = null,
}: Props) {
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
                {termId !== null && <input type="hidden" name="termId" value={termId} />}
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
        <Text size="xs" tt="uppercase" c="dimmed" fw={700}>
          Stages from {link.curriculumName}
        </Text>
      )}
    </Stack>
  )
}
