import { Checkbox, Input, Stack, Text } from '@mantine/core'

export type CurriculumStageOption = { position: number; name: string }

/** "Stages from Watersmart, 1–2 of 4" / "Stage 1 from Watersmart (of 4)". */
export function curriculumLinkLabel(curriculumName: string, count: number, total: number): string {
  return count === 1
    ? `Stage 1 from ${curriculumName} (of ${total})`
    : `Stages from ${curriculumName}, 1–${count} of ${total}`
}

/**
 * A Level covers its curriculum's stages 1..N, so the checklist is cumulative:
 * ticking stage k covers 1..k, unticking stage k leaves 1..k-1.
 */
export default function CurriculumStageChecklist({
  stages,
  value,
  onChange,
}: {
  stages: CurriculumStageOption[]
  value: number
  onChange: (count: number) => void
}) {
  return (
    <Input.Wrapper label="Stages">
      <Stack gap={6} mt={6}>
        {stages.map((stage) => (
          <Checkbox
            key={stage.position}
            label={`${stage.position}  ${stage.name}`}
            checked={stage.position <= value}
            onChange={(event) =>
              onChange(event.currentTarget.checked ? stage.position : stage.position - 1)
            }
          />
        ))}
      </Stack>
    </Input.Wrapper>
  )
}

/**
 * What saving a link would do to a Level's own stages: stages above the new
 * count are removed, and positions whose name differs are renamed.
 */
export function stageChangeNotes(
  current: { name: string; position: number }[],
  curriculumStages: CurriculumStageOption[],
  count: number
): { remove: string[]; rename: string[] } {
  if (count < 1) return { remove: [], rename: [] }
  const own = [...current].sort((a, b) => a.position - b.position)
  const covered = [...curriculumStages]
    .sort((a, b) => a.position - b.position)
    .slice(0, count)
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const rename = covered.flatMap((stage, index) =>
    own[index] && !same(own[index].name, stage.name) ? [`${own[index].name} → ${stage.name}`] : []
  )
  return { remove: own.slice(count).map((stage) => stage.name), rename }
}

export function StageChangeNotes({
  current,
  curriculumStages,
  count,
}: {
  current: { name: string; position: number }[]
  curriculumStages: CurriculumStageOption[]
  count: number
}) {
  const { remove, rename } = stageChangeNotes(current, curriculumStages, count)
  return (
    <>
      {remove.length > 0 && (
        <Text size="sm" c="orange.8">
          Saving will remove: {remove.join(', ')}
        </Text>
      )}
      {rename.length > 0 && (
        <Text size="sm" c="orange.8">
          Saving will rename: {rename.join(', ')}
        </Text>
      )}
    </>
  )
}
