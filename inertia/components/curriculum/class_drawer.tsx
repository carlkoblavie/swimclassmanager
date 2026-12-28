import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import {
  ActionIcon,
  Button,
  Chip,
  Drawer,
  Group,
  MultiSelect,
  NumberInput,
  ScrollArea,
  Stack,
  Tabs,
  Text,
  TextInput,
  Textarea,
  UnstyledButton,
} from '@mantine/core'
import { IconX } from '@tabler/icons-react'

export type LibraryClass = { id: number; name: string; durationMinutes: number }
type Option = { id: number; name: string }

/** A class's details as the drawer edits them. */
export type ClassDetails = {
  name: string
  durationMinutes: number
  lessonsCount: number | null
  mainObjective: string
  goals: string[]
  skillIds: number[]
  prerequisiteIds: number[]
}

type Props = {
  opened: boolean
  onClose: () => void
  /** The stage's skills, shown as chips. */
  stageSkills: Option[]
  /** The rest of the skills on offer, searched. */
  bank: Option[]
  /** Classes offered as the entry (pre-requisite). */
  classOptions: Option[]
} & (
  | {
      /** Add a new class to a stage, or place one from the library. */
      mode: 'add'
      stageId: number
      /** The code the new class will get, such as "1.2". */
      code: string
      /** Library classes not yet placed in this curriculum. */
      library: LibraryClass[]
    }
  | { mode: 'edit'; classId: number; initial: ClassDetails }
)

const EMPTY: ClassDetails = {
  name: '',
  durationMinutes: 45,
  lessonsCount: null,
  mainObjective: '',
  goals: [],
  skillIds: [],
  prerequisiteIds: [],
}

const failed = (page: { props: Record<string, unknown> }) =>
  Boolean((page.props.flash as { error?: string } | undefined)?.error)

/**
 * A curriculum class in one step, from the right: its name, duration, objective, entry,
 * assessment goals and skills. Adds a class to a stage ("Save and add next" keeps it open, and
 * the library is a tab) or edits one in place.
 */
export default function ClassDrawer(props: Props) {
  const { opened, onClose, stageSkills, bank, classOptions } = props
  const initial = props.mode === 'edit' ? props.initial : EMPTY
  const stageIds = new Set(stageSkills.map((skill) => skill.id))
  const library = props.mode === 'add' ? props.library : []

  const [tab, setTab] = useState<string | null>('create')
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [goals, setGoals] = useState<string[]>(initial.goals)
  const [goalDraft, setGoalDraft] = useState('')
  const [stageSkillIds, setStageSkillIds] = useState<string[]>(
    initial.skillIds.filter((id) => stageIds.has(id)).map(String)
  )
  const [otherSkillIds, setOtherSkillIds] = useState<string[]>(
    initial.skillIds.filter((id) => !stageIds.has(id)).map(String)
  )
  const [prerequisiteIds, setPrerequisiteIds] = useState<string[]>(
    initial.prerequisiteIds.map(String)
  )
  const [keepOpen, setKeepOpen] = useState(false)
  // Remounts the uncontrolled fields (name, minutes, objective) after a save.
  const [formKey, setFormKey] = useState(0)

  const matches = library.filter((entry) =>
    entry.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  function clear() {
    setPicked(null)
    setSearch('')
    setGoals(initial.goals)
    setGoalDraft('')
    setStageSkillIds(initial.skillIds.filter((id) => stageIds.has(id)).map(String))
    setOtherSkillIds(initial.skillIds.filter((id) => !stageIds.has(id)).map(String))
    setPrerequisiteIds(initial.prerequisiteIds.map(String))
    setFormKey((key) => key + 1)
  }

  function close() {
    clear()
    setTab('create')
    onClose()
  }

  function addGoal() {
    const text = goalDraft.trim()
    if (text) {
      setGoals((current) => [...current, text])
      setGoalDraft('')
    }
  }

  const skillIds = [...stageSkillIds, ...otherSkillIds]

  const fields = (
    errors: Partial<Record<string, string>>,
    processing: boolean,
    actions: React.ReactNode
  ) => (
    <Stack gap="md">
      {props.mode === 'edit' && (
        <>
          <input type="hidden" name="replaceDetails" value="true" />
          <Text size="xs" c="dimmed">
            This class is shared: changes show in every curriculum that uses it.
          </Text>
        </>
      )}
      {goals.map((goal, index) => (
        <input key={index} type="hidden" name="goals[]" value={goal} />
      ))}
      {skillIds.map((id) => (
        <input key={id} type="hidden" name="skillBankSkillIds[]" value={id} />
      ))}
      {prerequisiteIds.map((id) => (
        <input key={id} type="hidden" name="prerequisiteClassIds[]" value={id} />
      ))}

      <Group align="flex-start" grow wrap="nowrap">
        <TextInput
          name="name"
          label="Class name"
          placeholder="Floating basics"
          defaultValue={initial.name}
          required
          data-autofocus
          error={errors.name}
          style={{ flex: 3 }}
        />
        <NumberInput
          name="durationMinutes"
          label="Duration (minutes)"
          defaultValue={initial.durationMinutes}
          min={1}
          max={600}
          required
          error={errors.durationMinutes}
          style={{ flex: 1 }}
        />
      </Group>
      <NumberInput
        name="lessonsCount"
        label="Number of lessons"
        description="Lessons this class runs per cycle. Programs generates up to this many."
        defaultValue={initial.lessonsCount ?? ''}
        min={1}
        max={200}
        required
        error={errors.lessonsCount}
        maw={240}
      />

      <Textarea
        name="mainObjective"
        label="Main objective"
        placeholder="What a child can do by the end of this class"
        defaultValue={initial.mainObjective}
        autosize
        minRows={2}
        error={errors.mainObjective}
      />

      <MultiSelect
        label="Entry (pre-requisite)"
        placeholder={prerequisiteIds.length ? undefined : 'No pre-requisite'}
        data={classOptions.map((entry) => ({ value: String(entry.id), label: entry.name }))}
        value={prerequisiteIds}
        onChange={setPrerequisiteIds}
        searchable
        clearable
      />

      <Stack gap={6}>
        <Text size="sm" fw={500}>
          Assessment goals
        </Text>
        {goals.map((goal, index) => (
          <Group key={index} gap="xs" wrap="nowrap">
            <Text size="sm" c="dimmed" w={18}>
              {index + 1}
            </Text>
            <Text size="sm" style={{ flex: 1 }}>
              {goal}
            </Text>
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={`Remove goal ${goal}`}
              onClick={() => setGoals((current) => current.filter((_, i) => i !== index))}
            >
              <IconX size={14} />
            </ActionIcon>
          </Group>
        ))}
        <Group gap="xs" wrap="nowrap">
          <TextInput
            aria-label="New goal"
            placeholder="To be able to…"
            value={goalDraft}
            onChange={(event) => setGoalDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addGoal()
              }
            }}
            style={{ flex: 1 }}
          />
          <Button variant="default" onClick={addGoal} disabled={!goalDraft.trim()}>
            Add goal
          </Button>
        </Group>
      </Stack>

      <Stack gap={6}>
        <Text size="sm" fw={500}>
          Skills covered
        </Text>
        {stageSkills.length > 0 && (
          <>
            <Text size="xs" c="dimmed">
              From this stage
            </Text>
            <Chip.Group multiple value={stageSkillIds} onChange={setStageSkillIds}>
              <Group gap={6}>
                {stageSkills.map((skill) => (
                  <Chip key={skill.id} value={String(skill.id)} size="xs">
                    {skill.name}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
          </>
        )}
        <MultiSelect
          aria-label="Other skills"
          placeholder="Search the Skill Bank"
          data={bank.map((skill) => ({ value: String(skill.id), label: skill.name }))}
          value={otherSkillIds}
          onChange={setOtherSkillIds}
          searchable
        />
      </Stack>

      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={close} disabled={processing}>
          Cancel
        </Button>
        {actions}
      </Group>
    </Stack>
  )

  return (
    <Drawer
      opened={opened}
      onClose={close}
      position="right"
      size="lg"
      title={
        <Text fw={700}>{props.mode === 'add' ? `Add class ${props.code}` : 'Edit class'}</Text>
      }
    >
      {props.mode === 'edit' ? (
        <Form
          key={formKey}
          route="curriculum_classes.update"
          routeParams={{ id: props.classId }}
          options={{ preserveScroll: true }}
          onSuccess={(page) => !failed(page) && onClose()}
        >
          {({ processing, errors }) =>
            fields(
              errors,
              processing,
              <Button type="submit" loading={processing}>
                Save changes
              </Button>
            )
          }
        </Form>
      ) : (
        <Tabs value={tab} onChange={setTab} keepMounted={false}>
          <Tabs.List mb="md">
            <Tabs.Tab value="create">Create new</Tabs.Tab>
            <Tabs.Tab value="library" disabled={library.length === 0}>
              Pick from library
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="create">
            <Form
              key={formKey}
              route="curriculum_placements.store"
              routeParams={{ stageId: props.stageId }}
              options={{ preserveScroll: true }}
              onSuccess={(page) => {
                if (failed(page)) return
                if (keepOpen) {
                  clear()
                } else {
                  close()
                }
              }}
            >
              {({ processing, errors }) =>
                fields(
                  errors,
                  processing,
                  <>
                    <Button
                      type="submit"
                      variant="light"
                      loading={processing && keepOpen}
                      onClick={() => setKeepOpen(true)}
                    >
                      Save and add next
                    </Button>
                    <Button
                      type="submit"
                      loading={processing && !keepOpen}
                      onClick={() => setKeepOpen(false)}
                    >
                      Add class
                    </Button>
                  </>
                )
              }
            </Form>
          </Tabs.Panel>

          <Tabs.Panel value="library">
            <Form
              route="curriculum_placements.store"
              routeParams={{ stageId: props.stageId }}
              onSuccess={(page) => !failed(page) && close()}
            >
              {({ processing }) => (
                <Stack gap="sm">
                  <input type="hidden" name="classId" value={picked ?? ''} />
                  <TextInput
                    placeholder="Search the library"
                    aria-label="Search the library"
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                  />
                  <ScrollArea.Autosize mah={420}>
                    <Stack gap={4}>
                      {matches.length === 0 && (
                        <Text size="sm" c="dimmed">
                          {library.length === 0
                            ? 'Every class in the library is already in this curriculum.'
                            : 'No classes match.'}
                        </Text>
                      )}
                      {matches.map((entry) => (
                        <UnstyledButton
                          key={entry.id}
                          type="button"
                          onClick={() => setPicked(entry.id)}
                          p="xs"
                          bg={picked === entry.id ? 'blue.0' : undefined}
                          style={{
                            borderRadius: 'var(--mantine-radius-md)',
                            border: '1px solid var(--mantine-color-gray-3)',
                          }}
                        >
                          <Group justify="space-between" wrap="nowrap">
                            <Text size="sm" fw={700}>
                              {entry.name}
                            </Text>
                            <Text size="xs" c="dimmed">
                              {entry.durationMinutes} min
                            </Text>
                          </Group>
                        </UnstyledButton>
                      ))}
                    </Stack>
                  </ScrollArea.Autosize>
                  <Text size="xs" c="dimmed">
                    A library class brings its objective, goals and skills. It is shared: changing
                    it later changes every curriculum that uses it.
                  </Text>
                  <Group justify="flex-end" gap="xs">
                    <Button variant="default" onClick={close}>
                      Cancel
                    </Button>
                    <Button type="submit" loading={processing} disabled={picked === null}>
                      Add class
                    </Button>
                  </Group>
                </Stack>
              )}
            </Form>
          </Tabs.Panel>
        </Tabs>
      )}
    </Drawer>
  )
}
