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

type Props = {
  opened: boolean
  onClose: () => void
  stageId: number
  /** The code the new class will get, such as "1.2". */
  code: string
  /** Library classes not yet placed in this curriculum. */
  library: LibraryClass[]
  /** The stage's skills, offered first. */
  stageSkills: Option[]
  /** The rest of the organisation's Skill Bank. */
  bank: Option[]
  /** The organisation's classes, offered as the entry (pre-requisite). */
  classOptions: Option[]
}

const failed = (page: { props: Record<string, unknown> }) =>
  Boolean((page.props.flash as { error?: string } | undefined)?.error)

/**
 * "Add class" in one step: a new class with its objective, entry, assessment goals and skills,
 * or a class picked from the library. "Save and add next" keeps the drawer open for the next one.
 */
export default function AddClassDrawer({
  opened,
  onClose,
  stageId,
  code,
  library,
  stageSkills,
  bank,
  classOptions,
}: Props) {
  const [tab, setTab] = useState<string | null>('create')
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [goals, setGoals] = useState<string[]>([])
  const [goalDraft, setGoalDraft] = useState('')
  const [stageSkillIds, setStageSkillIds] = useState<string[]>([])
  const [otherSkillIds, setOtherSkillIds] = useState<string[]>([])
  const [prerequisiteIds, setPrerequisiteIds] = useState<string[]>([])
  const [keepOpen, setKeepOpen] = useState(false)
  // Remounts the uncontrolled fields (name, minutes, objective) after a save.
  const [formKey, setFormKey] = useState(0)

  const matches = library.filter((entry) =>
    entry.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  function clear() {
    setPicked(null)
    setSearch('')
    setGoals([])
    setGoalDraft('')
    setStageSkillIds([])
    setOtherSkillIds([])
    setPrerequisiteIds([])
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

  return (
    <Drawer
      opened={opened}
      onClose={close}
      position="right"
      size="lg"
      title={<Text fw={700}>{`Add class ${code}`}</Text>}
    >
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
            routeParams={{ stageId }}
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
            {({ processing, errors }) => (
              <Stack gap="md">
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
                    required
                    data-autofocus
                    error={errors.name}
                    style={{ flex: 3 }}
                  />
                  <NumberInput
                    name="durationMinutes"
                    label="Duration (minutes)"
                    defaultValue={45}
                    min={1}
                    max={600}
                    required
                    error={errors.durationMinutes}
                    style={{ flex: 1 }}
                  />
                </Group>

                <Textarea
                  name="mainObjective"
                  label="Main objective"
                  placeholder="What a child can do by the end of this class"
                  autosize
                  minRows={2}
                  error={errors.mainObjective}
                />

                <MultiSelect
                  label="Entry (pre-requisite)"
                  placeholder={prerequisiteIds.length ? undefined : 'No pre-requisite'}
                  data={classOptions.map((entry) => ({
                    value: String(entry.id),
                    label: entry.name,
                  }))}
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
                  <Button variant="default" onClick={close}>
                    Cancel
                  </Button>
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
                </Group>
              </Stack>
            )}
          </Form>
        </Tabs.Panel>

        <Tabs.Panel value="library">
          <Form
            route="curriculum_placements.store"
            routeParams={{ stageId }}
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
                  A library class brings its objective, goals and skills. It is shared: changing it
                  later changes every curriculum that uses it.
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
    </Drawer>
  )
}
