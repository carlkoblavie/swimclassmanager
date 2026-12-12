import { Checkbox, Input, Stack } from '@mantine/core'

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
