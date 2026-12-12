import { useState } from 'react'
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core'
import { IconFileDescription, IconPencil, IconStack2, IconTrash } from '@tabler/icons-react'
import LevelForm, { type CurriculumChoice, type LevelDraft } from '~/components/level_form'
import { curriculumLinkLabel } from '~/components/curriculum_stage_checklist'
import { LevelFields } from '~/components/program_level_add_form'

type Props = {
  errors: Record<string, string>
  initial?: { name: string; description: string; levels: LevelDraft[] }
  curriculumOptions?: CurriculumChoice[]
}

function SectionHeading({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
}) {
  return (
    <Group gap="sm" wrap="nowrap">
      <ThemeIcon variant="light" size="lg" radius="md">
        {icon}
      </ThemeIcon>
      <div>
        <Title order={3} fz="lg">
          {title}
        </Title>
        <Text size="sm" c="dimmed">
          {subtitle}
        </Text>
      </div>
    </Group>
  )
}

function formatDraftAmount(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) {
    return ''
  }

  const [whole, decimal] = trimmed.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return decimal === undefined ? grouped : `${grouped}.${decimal}`
}

export default function ProgramFormBody({ errors, initial, curriculumOptions = [] }: Props) {
  const [levels, setLevels] = useState<LevelDraft[]>(initial?.levels ?? [])
  // 'new' shows the inline add form; a number edits that level in place.
  const [levelFormTarget, setLevelFormTarget] = useState<'new' | number | null>(null)

  const openLevelForm = (target: 'new' | number) => {
    setLevelFormTarget(target)
  }

  const closeLevelForm = () => setLevelFormTarget(null)

  const remove = (index: number) => setLevels((current) => current.filter((_, i) => i !== index))
  const save = (draft: LevelDraft) => {
    setLevels((current) =>
      levelFormTarget === 'new' || levelFormTarget === null
        ? [...current, draft]
        : current.map((level, i) => (i === levelFormTarget ? draft : level))
    )
    setLevelFormTarget(null)
  }

  return (
    <>
      <Stack gap="lg">
        <Card>
          <Stack gap="md">
            <SectionHeading
              icon={<IconFileDescription size={20} stroke={1.6} />}
              title="Basic information"
              subtitle="General details about the program, visible to staff and parents."
            />
            <TextInput
              label="Program name"
              name="name"
              defaultValue={initial?.name}
              error={errors.name}
            />
            <Textarea
              label="Description"
              name="description"
              defaultValue={initial?.description}
              error={errors.description}
              autosize
              minRows={3}
            />
          </Stack>
        </Card>

        <Group justify="space-between" align="flex-start">
          <SectionHeading
            icon={<IconStack2 size={20} stroke={1.6} />}
            title="Curriculum hierarchy"
            subtitle="Define the progression path: the levels swimmers move through."
          />
          <Button variant="light" size="sm" onClick={() => openLevelForm('new')}>
            Add level
          </Button>
        </Group>

        {levelFormTarget === 'new' && (
          <LevelForm
            curriculumOptions={curriculumOptions}
            onCancel={closeLevelForm}
            onSave={save}
          />
        )}

        {levels.length === 0 ? (
          <Card>
            <Text c="dimmed" size="sm">
              No levels added yet. Add at least one.
            </Text>
          </Card>
        ) : (
          levels.map((level, index) => {
            return (
              <Card key={index}>
                <Stack gap="sm">
                  <Group justify="space-between" align="flex-start" wrap="nowrap">
                    <div>
                      <Group gap="xs">
                        <Badge variant="light" size="lg">
                          Level
                        </Badge>
                        <Text fw={700} fz="lg">
                          {level.name}
                        </Text>
                        {level.code && (
                          <Badge variant="light" color="gray" size="sm">
                            {level.code}
                          </Badge>
                        )}
                      </Group>
                      <Text size="sm" mt={4}>
                        {level.ageGroup} · GHS {formatDraftAmount(level.defaultFee)} ·{' '}
                        {level.classesCount} classes —{' '}
                        <Text span size="sm" c="dimmed">
                          {level.description}
                        </Text>
                      </Text>
                    </div>
                    <Group gap="xs" wrap="nowrap">
                      <Tooltip label="Edit level">
                        <ActionIcon
                          variant="default"
                          aria-label="Edit"
                          onClick={() => openLevelForm(index)}
                        >
                          <IconPencil size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label="Remove level">
                        <ActionIcon
                          variant="default"
                          aria-label="Remove"
                          onClick={() => remove(index)}
                        >
                          <IconTrash size={16} color="var(--mantine-color-red-7)" />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Group>

                  <Divider />

                  <Stack gap={4}>
                    <Text fw={700}>Curriculum</Text>
                    {(() => {
                      const linked = curriculumOptions.find(
                        (option) => option.id.toString() === level.curriculumId
                      )
                      const count = Number(level.stageCount) || 0
                      const shown = linked
                        ? linked.stages.filter((stage) => stage.position <= count)
                        : level.stages
                      return (
                        <>
                          <Text size="sm">
                            {linked && count > 0
                              ? curriculumLinkLabel(linked.name, count, linked.stageCount)
                              : 'No curriculum yet'}
                          </Text>
                          {shown.length > 0 && (
                            <Text size="sm" c="dimmed">
                              Stages: {shown.map((stage) => stage.name).join(' -> ')}
                            </Text>
                          )}
                        </>
                      )
                    })()}
                  </Stack>

                  {levelFormTarget === index && (
                    <LevelForm
                      key={index}
                      initial={level}
                      curriculumOptions={curriculumOptions}
                      onCancel={closeLevelForm}
                      onSave={save}
                    />
                  )}
                </Stack>
              </Card>
            )
          })
        )}

        {errors.levels && (
          <Text c="red" size="sm">
            {errors.levels}
          </Text>
        )}

        {levels.map((level, index) => (
          <LevelFields key={index} level={level} index={index} />
        ))}
      </Stack>
    </>
  )
}
