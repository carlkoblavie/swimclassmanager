import { useState } from 'react'
import { router } from '@inertiajs/react'
import {
  Button,
  Divider,
  Drawer,
  Group,
  Modal,
  NativeSelect,
  NumberInput,
  Stack,
  Switch,
  Text,
} from '@mantine/core'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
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

function formatCedis(amount: number): string {
  return `GHS ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

/** Asks before a change that affects what parents pay or what the Level teaches. */
function ConfirmChange({
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  message: string | null
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Modal opened={message !== null} onClose={onCancel} title="Confirm change" centered>
      <Stack gap="md">
        <Text size="sm">{message}</Text>
        <Group justify="flex-end" gap="sm">
          <Button type="button" variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** This school's fee and availability for the Level; a changed fee asks first. */
function FeeAndAvailability({
  level,
  termId,
  onSaved,
}: {
  level: Data.Level
  termId: number | null
  onSaved: () => void
}) {
  // An empty fee falls back to the Level's default fee.
  const overridden = level.fee.raw !== level.defaultFee.raw
  const savedFee: string | number = overridden ? level.fee.raw / 100 : ''
  const [fee, setFee] = useState<string | number>(savedFee)
  const [available, setAvailable] = useState(level.available)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [processing, setProcessing] = useState(false)

  const newFee = fee === '' ? null : Number(fee)
  const newFeeLabel =
    newFee === null ? `the default, ${level.defaultFee.formatted}` : formatCedis(newFee)

  const save = () => {
    setConfirming(null)
    router.patch(
      urlFor('level_settings.update', { id: level.id }),
      { fee: newFee, available, ...(termId !== null ? { termId } : {}) },
      {
        preserveState: 'errors',
        onSuccess: onSaved,
        onStart: () => setProcessing(true),
        onFinish: () => setProcessing(false),
        onError: (failed) => setErrors(failed as Record<string, string>),
      }
    )
  }

  return (
    <Stack gap="sm" align="flex-start">
      <NumberInput
        label="Your fee (GHS)"
        description={`Leave empty for the default, ${level.defaultFee.formatted}`}
        value={fee}
        onChange={setFee}
        min={0}
        decimalScale={2}
        error={errors.fee}
        w={240}
      />
      <Switch
        label="Available to your school"
        checked={available}
        onChange={(event) => setAvailable(event.currentTarget.checked)}
      />
      <Button
        type="button"
        size="xs"
        loading={processing}
        onClick={() =>
          String(fee) === String(savedFee)
            ? save()
            : setConfirming(
                `Change the fee for ${level.name} from ${level.fee.formatted} to ${newFeeLabel}?`
              )
        }
      >
        Save settings
      </Button>
      <ConfirmChange
        message={confirming}
        confirmLabel="Change fee"
        onCancel={() => setConfirming(null)}
        onConfirm={save}
      />
    </Stack>
  )
}

/** Which curriculum, and how many of its stages, the Level follows; a change asks first. */
function CurriculumLink({
  level,
  link,
  options,
  termId,
  onSaved,
}: {
  level: Data.Level
  link: LevelCurriculumLink
  options: LevelCurriculumOption[]
  termId: number | null
  onSaved: () => void
}) {
  const [curriculumId, setCurriculumId] = useState(link.curriculumId?.toString() ?? '')
  const [stageCount, setStageCount] = useState(link.stageCount ?? 0)
  const [stageError, setStageError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  // The controller includes the linked curriculum even if it is no longer published.
  const chosen = options.find((option) => option.id.toString() === curriculumId)
  const changed =
    curriculumId !== (link.curriculumId?.toString() ?? '') ||
    (chosen !== undefined && stageCount !== (link.stageCount ?? 0))

  const save = () => {
    setConfirming(null)
    router.put(
      urlFor('level_curricula.update', { id: level.id }),
      {
        curriculumId: chosen ? chosen.id : null,
        stageCount: chosen ? stageCount : null,
        ...(termId !== null ? { termId } : {}),
      },
      {
        onSuccess: onSaved,
        onStart: () => setProcessing(true),
        onFinish: () => setProcessing(false),
      }
    )
  }

  return (
    <Stack gap="md" align="flex-start">
      <NativeSelect
        label="Curriculum"
        value={curriculumId}
        onChange={(event) => {
          setCurriculumId(event.currentTarget.value)
          setStageCount(0)
        }}
        data={[
          { value: '', label: 'No curriculum' },
          ...options.map((option) => ({ value: option.id.toString(), label: option.name })),
        ]}
      />
      {chosen && (
        <CurriculumStageChecklist
          stages={chosen.stages}
          value={stageCount}
          onChange={(count) => {
            setStageCount(count)
            setStageError(null)
          }}
        />
      )}
      {chosen && (
        <StageChangeNotes
          current={level.stages}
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
        type="button"
        size="xs"
        loading={processing}
        disabled={!changed}
        onClick={() => {
          if (chosen && stageCount < 1) {
            setStageError('Choose at least stage 1')
            return
          }
          setConfirming(
            chosen
              ? `Change this Level's curriculum stages to ${chosen.name}, ${
                  stageCount === 1 ? 'stage 1' : `stages 1–${stageCount}`
                }?`
              : "Unlink this Level's curriculum?"
          )
        }}
      >
        Save curriculum
      </Button>
      <ConfirmChange
        message={confirming}
        confirmLabel="Change curriculum"
        onCancel={() => setConfirming(null)}
        onConfirm={save}
      />
    </Stack>
  )
}

/**
 * The Level's settings for program managers, in a drawer: this school's fee and
 * availability, and the curriculum link. Each save returns to the Level selection.
 */
export default function LevelSettingsDrawer({
  opened,
  onClose,
  level,
  link,
  options,
  termId,
}: {
  opened: boolean
  onClose: () => void
  level: Data.Level
  link: LevelCurriculumLink
  options: LevelCurriculumOption[]
  termId: number | null
}) {
  return (
    <Drawer opened={opened} onClose={onClose} position="right" title="Level settings" size="md">
      {/* Saving closes the drawer; reopening starts from the saved values. */}
      <Stack
        gap="lg"
        key={`${level.fee.raw}-${level.available}-${link.curriculumId}-${link.stageCount}`}
      >
        <FeeAndAvailability level={level} termId={termId} onSaved={onClose} />
        <Divider />
        <CurriculumLink
          level={level}
          link={link}
          options={options}
          termId={termId}
          onSaved={onClose}
        />
      </Stack>
    </Drawer>
  )
}
