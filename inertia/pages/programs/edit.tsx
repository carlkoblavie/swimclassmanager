import { Button, Container, Group, Stack, Text, Title } from '@mantine/core'
import { Form } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import type { InertiaProps } from '~/types'
import ProgramFormBody from '~/components/program_form_body'
import type { CurriculumChoice, LevelDraft } from '~/components/level_form'

type PageProps = InertiaProps<{
  program: Data.Program.Variants['forEdit']
  termId: number | null
  curriculumOptions: CurriculumChoice[]
}>

export default function EditProgram({ program, termId, curriculumOptions }: PageProps) {
  const initial = {
    name: program.name,
    description: program.description,
    levels: program.levels.map(
      (level): LevelDraft => ({
        id: level.id,
        code: level.code,
        name: level.name,
        ageGroup: level.ageGroup,
        description: level.description,
        defaultFee: String(level.defaultFee),
        classesCount: level.classesCount === null ? '' : String(level.classesCount),
        audience: level.audience,
        curriculumId: level.curriculumId === null ? '' : String(level.curriculumId),
        stageCount:
          level.curriculumId === null || !level.stageCount ? '' : String(level.stageCount),
        savedLink: `${level.curriculumId ?? ''}|${level.curriculumId === null ? '' : (level.stageCount ?? '')}`,
        stages: level.stages.map((stage) => ({ name: stage.name, position: stage.position })),
      })
    ),
  }

  return (
    <Container size="lg" py="xl">
      <Form route="programs.update" routeParams={{ id: program.id }}>
        {({ errors, processing }) => (
          <Stack gap="lg">
            {termId !== null && <input type="hidden" name="termId" value={termId} />}
            <Group justify="space-between" align="flex-start">
              <div>
                <Title order={1}>Edit program</Title>
                <Text c="dimmed" size="sm">
                  Update the program details and its levels.
                </Text>
              </div>
              <Button type="submit" loading={processing}>
                Save changes
              </Button>
            </Group>

            <ProgramFormBody
              errors={errors}
              initial={initial}
              curriculumOptions={curriculumOptions}
            />
          </Stack>
        )}
      </Form>
    </Container>
  )
}
