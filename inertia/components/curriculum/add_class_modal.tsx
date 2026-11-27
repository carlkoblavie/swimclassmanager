import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import {
  Button,
  Group,
  Modal,
  NumberInput,
  ScrollArea,
  Stack,
  Tabs,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core'

export type LibraryClass = { id: number; name: string; durationMinutes: number }

type Props = {
  opened: boolean
  onClose: () => void
  stageId: number
  /** The code the new class will get, such as "1.2". */
  code: string
  /** Library classes not yet placed in this curriculum. */
  library: LibraryClass[]
}

export default function AddClassModal({ opened, onClose, stageId, code, library }: Props) {
  const [tab, setTab] = useState<string | null>(library.length > 0 ? 'library' : 'create')
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<number | null>(null)

  const matches = library.filter((entry) =>
    entry.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  function close() {
    setPicked(null)
    setSearch('')
    onClose()
  }

  return (
    <Modal opened={opened} onClose={close} title={`Add class ${code}`} centered>
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List mb="md">
          <Tabs.Tab value="library">Pick from library</Tabs.Tab>
          <Tabs.Tab value="create">Create new</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="library">
          <Form route="curriculum_placements.store" routeParams={{ stageId }} onSuccess={close}>
            {({ processing }) => (
              <Stack gap="sm">
                <input type="hidden" name="classId" value={picked ?? ''} />
                <TextInput
                  placeholder="Search the library"
                  aria-label="Search the library"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                />
                <ScrollArea.Autosize mah={280}>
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

        <Tabs.Panel value="create">
          <Form
            route="curriculum_placements.store"
            routeParams={{ stageId }}
            resetOnSuccess
            onSuccess={close}
          >
            {({ processing, errors }) => (
              <Stack gap="sm">
                <TextInput
                  name="name"
                  label="Class name"
                  placeholder="Floating basics"
                  required
                  error={errors.name}
                />
                <NumberInput
                  name="durationMinutes"
                  label="Duration (minutes)"
                  defaultValue={45}
                  min={1}
                  max={600}
                  required
                  error={errors.durationMinutes}
                />
                <Group justify="flex-end" gap="xs">
                  <Button variant="default" onClick={close}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={processing}>
                    Add class
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        </Tabs.Panel>
      </Tabs>
    </Modal>
  )
}
