import { useState } from 'react'
import { router } from '@inertiajs/react'
import {
  Button,
  Divider,
  Drawer,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Switch,
  Text,
} from '@mantine/core'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import CurriculumStageChecklist, { StageChangeNotes } from '~/components/curriculum_stage_checklist'
import LevelInstructorsModal, { stageInstructorSummary } from '~/components/level_instructors_modal'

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

/** Asks before a change that affects what the Level teaches. */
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

/** Whether this school runs the Level. Prices live on the Plans menu. */
function Availability({
  level,
  termId,
  onSaved,
}: {
  level: Data.Level
  termId: number | null
  onSaved: () => void
}) {
  const [available, setAvailable] = useState(level.available)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [processing, setProcessing] = useState(false)

  const save = () => {
    router.patch(
      urlFor('level_settings.update', { id: level.id }),
      { available, ...(termId !== null ? { termId } : {}) },
      {
        preserveState: 'errors',
        onSuccess: onSaved,
        onStart: () => {
          setErrors({})
          setProcessing(true)
        },
        onFinish: () => setProcessing(false),
        onError: (failed) => setErrors(failed as Record<string, string>),
      }
    )
  }

  // Errors on fields the drawer has no input for (termId) still need showing.
  const otherErrors = Object.entries(errors)
    .filter(([field]) => field !== 'available')
    .map(([, message]) => message)

  return (
    <Stack gap="sm" align="flex-start">
      <Switch
        label="Available to your school"
        checked={available}
        onChange={(event) => setAvailable(event.currentTarget.checked)}
        error={errors.available}
      />
      <Text size="xs" c="dimmed">
        Prices are set on the Plans menu.
      </Text>
      {otherErrors.map((message) => (
        <Text key={message} c="red" size="sm">
          {message}
        </Text>
      ))}
      <Button type="button" size="xs" loading={processing} onClick={save}>
        Save settings
      </Button>
    </Stack>
  )
}

/**
 * Who takes the Level's learners through its stages: one lead and any supporting instructors,
 * set once for every stage. Stages staffed differently (from before) show as mixed until saved.
 */
function Instructors({
  level,
  termId,
  instructorOptions,
  pendingInstructorOptions,
  onSaved,
}: {
  level: Data.Level
  termId: number | null
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  onSaved: () => void
}) {
  const [editing, setEditing] = useState(false)
  const sets = level.stages.map((stage) => stage.instructors ?? [])
  const signature = (set: (typeof sets)[number]) =>
    set
      .map((instructor) => `${instructor.type}:${instructor.id}:${instructor.role}`)
      .sort()
      .join(',')
  const mixed = new Set(sets.map(signature)).size > 1
  const current = sets.find((set) => set.length > 0) ?? []

  return (
    <Stack gap="sm" align="flex-start">
      <div>
        <Text size="sm" fw={600}>
          Instructors
        </Text>
        <Text size="sm" mt={2} data-testid="level-instructors">
          {mixed ? 'Different instructors on each stage' : stageInstructorSummary(current)}
        </Text>
        <Text size="xs" c="dimmed" mt={2}>
          {level.stages.length === 0
            ? 'Link a curriculum below to give this Level stages first.'
            : mixed
              ? 'Saving sets the same instructors on every stage.'
              : 'They take learners through every stage, with all its classes and lessons.'}
        </Text>
      </div>
      <Button
        type="button"
        size="xs"
        variant="default"
        disabled={level.stages.length === 0}
        onClick={() => setEditing(true)}
      >
        Manage instructors
      </Button>
      <LevelInstructorsModal
        opened={editing}
        levelId={level.id}
        levelName={level.name}
        termId={termId}
        current={mixed ? [] : current}
        instructorOptions={instructorOptions}
        pendingInstructorOptions={pendingInstructorOptions}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          onSaved()
        }}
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
 * The Level's settings for program managers, in a drawer: this school's
 * availability, its instructors, and the curriculum link. Each save returns to the Level
 * selection.
 */
export default function LevelSettingsDrawer({
  opened,
  onClose,
  level,
  link,
  options,
  termId,
  instructorOptions,
  pendingInstructorOptions,
}: {
  opened: boolean
  onClose: () => void
  level: Data.Level
  link: LevelCurriculumLink
  options: LevelCurriculumOption[]
  termId: number | null
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
}) {
  return (
    <Drawer opened={opened} onClose={onClose} position="right" title="Level settings" size="md">
      {/* Saving closes the drawer; reopening starts from the saved values. */}
      <Stack gap="lg" key={`${level.available}-${link.curriculumId}-${link.stageCount}`}>
        <Availability level={level} termId={termId} onSaved={onClose} />
        <Divider />
        <Instructors
          level={level}
          termId={termId}
          instructorOptions={instructorOptions}
          pendingInstructorOptions={pendingInstructorOptions}
          onSaved={onClose}
        />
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
