import { Form } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Divider,
  Drawer,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { useEffect, useState } from 'react'
import { urlFor } from '~/client'

export type CatalogStage = { id: number; name: string; position: number }
export type CatalogLevel = { id: number; name: string; stages: CatalogStage[] }
export type CatalogProgram = { id: number; name: string; levels: CatalogLevel[] }

export type AssignedStage = {
  levelStageId: number
  name: string
  levelId: number | null
  levelName: string | null
  position: number
  status: 'upcoming' | 'current' | 'completed'
}

/** What the Assign stages drawer and the withdraw confirmation need to know about a learner. */
export type PlacementLearner = {
  id: number
  enrollmentId: number
  name: string
  age: number | null
  signupLevel: { id: number; name: string }
  plan: { name: string; price: string } | null
  stages: AssignedStage[]
}

/**
 * Confirms withdrawing a learner: it offboards them, the same as Offboard in the sign-up
 * drawer, so they come off classes, lessons from today and Finance, and keep their history.
 */
export function WithdrawModal({
  learner,
  onClose,
}: {
  learner: Pick<PlacementLearner, 'id' | 'name'> | null
  onClose: () => void
}) {
  return (
    <Modal
      opened={learner !== null}
      onClose={onClose}
      title={learner ? `Withdraw ${learner.name}?` : ''}
      centered
      zIndex={2000}
    >
      {learner && (
        <Form
          route="learners.offboard"
          routeParams={{ id: learner.id }}
          options={{ preserveScroll: true }}
          onSuccess={(page) => {
            const flash = page.props.flash as { error?: string } | undefined
            if (!flash?.error) onClose()
          }}
        >
          {({ processing, errors }) => (
            <Stack gap="md">
              <Text size="sm">
                They come off their class and every lesson from today. Anything they still owe stays
                owed and shows under Finance’s Withdrawn filter. Past lessons, attendance and
                details are kept, and you can undo it from their sign-up.
              </Text>
              <Textarea
                name="reason"
                label="Reason (optional)"
                placeholder="For example, moved to another school"
                autosize
                minRows={2}
                error={errors.reason}
              />
              <Group justify="flex-end" gap="sm">
                <Button type="button" variant="default" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Withdraw
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      )}
    </Modal>
  )
}

type PauseTarget = { enrollmentId: number; name: string }

/**
 * Pauses a learner's enrolment. They keep their plan, stages, credits and anything they owe,
 * and come off registers and the Dashboard until an administrator resumes them. The return
 * date is optional and only a reminder.
 */
export function PauseModal({
  learner,
  onClose,
}: {
  learner: PauseTarget | null
  onClose: () => void
}) {
  const today = new Date().toLocaleDateString('en-CA')
  return (
    <Modal
      opened={learner !== null}
      onClose={onClose}
      title={learner ? `Pause ${learner.name}?` : ''}
      centered
      zIndex={2000}
    >
      {learner && (
        <Form
          route="enrolment.pause"
          options={{ preserveScroll: true }}
          onSuccess={(page) => {
            const flash = page.props.flash as { error?: string } | undefined
            if (!flash?.error) onClose()
          }}
        >
          {({ processing, errors }) => (
            <Stack gap="md">
              <input type="hidden" name="enrollmentId" value={learner.enrollmentId} />
              <Text size="sm">
                They come off class registers and the Dashboard until you resume them. Their plan,
                stages and unused lessons are kept, and anything they owe stays owed.
              </Text>
              <Textarea
                name="reason"
                label="Reason (optional)"
                placeholder="For example, travelling until February"
                autosize
                minRows={2}
                error={errors.reason}
              />
              <TextInput
                type="date"
                name="resumeOn"
                label="Expected back (optional)"
                description="A reminder only. They return when you resume them."
                min={today}
                error={errors.resumeOn}
              />
              <Group justify="flex-end" gap="sm">
                <Button type="button" variant="default" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Pause
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      )}
    </Modal>
  )
}

/** Confirms resuming a paused learner, which puts them back on their class register. */
export function ResumeModal({
  learner,
  onClose,
}: {
  learner: PauseTarget | null
  onClose: () => void
}) {
  return (
    <Modal
      opened={learner !== null}
      onClose={onClose}
      title={learner ? `Resume ${learner.name}?` : ''}
      centered
      zIndex={2000}
    >
      {learner && (
        <Form
          route="enrolment.resume"
          options={{ preserveScroll: true }}
          onSuccess={(page) => {
            const flash = page.props.flash as { error?: string } | undefined
            if (!flash?.error) onClose()
          }}
        >
          {({ processing }) => (
            <Stack gap="md">
              <input type="hidden" name="enrollmentId" value={learner.enrollmentId} />
              <Text size="sm">
                They go back on their class register and the Dashboard from their next lesson.
              </Text>
              <Group justify="flex-end" gap="sm">
                <Button type="button" variant="default" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Resume
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      )}
    </Modal>
  )
}

export function AssignStagesDrawer({
  learner,
  catalog,
  opened,
  onClose,
}: {
  learner: PlacementLearner | null
  catalog: CatalogProgram[]
  opened: boolean
  onClose: () => void
}) {
  const [programId, setProgramId] = useState('')
  const [levelId, setLevelId] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const [step, setStep] = useState<'select' | 'confirm'>('select')
  const [saving, setSaving] = useState(false)

  // When a learner opens, default the drill-down to the level they're currently
  // in (from their assigned stages) or their signup level, and reset the step.
  useEffect(() => {
    if (!learner || !opened) {
      return
    }
    const targetLevelId = learner.stages[0]?.levelId ?? learner.signupLevel.id
    const program = catalog.find((p) => p.levels.some((l) => l.id === targetLevelId))
    setProgramId(program ? String(program.id) : String(catalog[0]?.id ?? ''))
    setLevelId(String(targetLevelId))
    setSelected(learner.stages.map((stage) => stage.levelStageId))
    setStep('select')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [learner?.enrollmentId, opened])

  const program = catalog.find((p) => String(p.id) === programId)
  const level = program?.levels.find((l) => String(l.id) === levelId)

  const changeProgram = (value: string) => {
    setProgramId(value)
    const nextProgram = catalog.find((p) => String(p.id) === value)
    const nextLevel = nextProgram?.levels[0]
    setLevelId(nextLevel ? String(nextLevel.id) : '')
    setSelected([])
  }

  const changeLevel = (value: string) => {
    setLevelId(value)
    setSelected([])
  }

  const toggleAll = () => {
    const ids = (level?.stages ?? []).map((stage) => stage.id)
    setSelected((current) => (current.length === ids.length ? [] : ids))
  }

  const submit = () => {
    if (!learner) {
      return
    }
    setSaving(true)
    router.post(
      urlFor('enrolment.assign_stages'),
      { enrollmentId: learner.enrollmentId, levelStageIds: selected },
      { onSuccess: onClose, onFinish: () => setSaving(false) }
    )
  }

  const unassign = () => {
    if (!learner) {
      return
    }
    router.post(
      urlFor('enrolment.remove_stages'),
      { enrollmentId: learner.enrollmentId },
      { onSuccess: onClose }
    )
  }

  return (
    <Drawer opened={opened} onClose={onClose} position="right" size={480} title={null} padding={0}>
      {learner && (
        <Stack gap={0} mih="100%">
          <Box p="lg">
            <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.14em">
              Assign stages
            </Text>
            <Title order={2} mt={4}>
              {learner.name}
            </Title>
            <Text c="dimmed" mt={2}>
              Signed up for {learner.signupLevel.name}
              {learner.plan ? ` · ${learner.plan.name} · ${learner.plan.price}` : ''} ·{' '}
              {learner.age === null ? 'age unknown' : `age ${learner.age}`}
            </Text>
          </Box>
          <Divider />

          {step === 'select' ? (
            <Stack gap="md" p="lg" style={{ flex: 1 }}>
              <Text size="sm" c="dimmed">
                Drill down to the level, then pick the stages to assign this learner to.
              </Text>

              <NativeSelect
                label="Program"
                value={programId}
                onChange={(event) => changeProgram(event.currentTarget.value)}
                data={catalog.map((p) => ({ value: String(p.id), label: p.name }))}
              />
              <NativeSelect
                label="Level"
                value={levelId}
                onChange={(event) => changeLevel(event.currentTarget.value)}
                data={(program?.levels ?? []).map((l) => ({
                  value: String(l.id),
                  label: l.name,
                }))}
              />

              <Box>
                <Group justify="space-between" align="baseline" mb="xs">
                  <Text size="sm" fw={600}>
                    Stages
                  </Text>
                  {(level?.stages.length ?? 0) > 0 && (
                    <Button variant="subtle" size="compact-xs" onClick={toggleAll}>
                      {selected.length === level?.stages.length ? 'Clear all' : 'Select all'}
                    </Button>
                  )}
                </Group>
                <Stack gap="xs">
                  {!level || level.stages.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      This level has no stages yet.
                    </Text>
                  ) : (
                    level.stages.map((stage, index) => {
                      const orderedIds = level.stages.map((s) => s.id)
                      const checked = selected.includes(stage.id)
                      return (
                        <Box
                          key={stage.id}
                          p="sm"
                          style={{
                            border: '1px solid var(--mantine-color-gray-3)',
                            borderRadius: 10,
                          }}
                        >
                          <Checkbox
                            checked={checked}
                            onChange={() =>
                              // Stages are progressive: selecting one selects
                              // every stage up to it; clearing one clears it
                              // and everything after. No gaps.
                              setSelected(
                                checked
                                  ? orderedIds.slice(0, index)
                                  : orderedIds.slice(0, index + 1)
                              )
                            }
                            label={<Text>{stage.name}</Text>}
                          />
                        </Box>
                      )
                    })
                  )}
                </Stack>
              </Box>
            </Stack>
          ) : (
            <Stack gap="sm" p="lg" style={{ flex: 1 }}>
              <Text size="sm" c="dimmed">
                Confirm this assignment for {learner.name}.
              </Text>
              <Box
                p="md"
                style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 12 }}
              >
                <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.1em">
                  {program?.name}
                </Text>
                <Text fw={700} mt={2}>
                  {level?.name}
                </Text>
                <Group gap={6} mt="sm" wrap="wrap">
                  {(level?.stages ?? [])
                    .filter((stage) => selected.includes(stage.id))
                    .map((stage) => (
                      <Badge key={stage.id} color="aqua" variant="light" radius="sm">
                        {stage.name}
                      </Badge>
                    ))}
                </Group>
              </Box>
              <Text size="xs" c="dimmed">
                This replaces the learner’s current stage assignment.
              </Text>
            </Stack>
          )}

          <Box p="lg" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
            {step === 'select' ? (
              <Group justify="space-between">
                {learner.stages.length > 0 ? (
                  <Button type="button" variant="subtle" color="red" onClick={unassign}>
                    Unassign
                  </Button>
                ) : (
                  <span />
                )}
                <Group gap="sm">
                  <Button type="button" variant="default" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setStep('confirm')}
                    disabled={selected.length === 0}
                  >
                    Review
                  </Button>
                </Group>
              </Group>
            ) : (
              <Group justify="space-between">
                <Button type="button" variant="default" onClick={() => setStep('select')}>
                  Back
                </Button>
                <Button type="button" onClick={submit} loading={saving}>
                  Confirm &amp; save
                </Button>
              </Group>
            )}
          </Box>
        </Stack>
      )}
    </Drawer>
  )
}
