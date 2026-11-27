import { Form } from '@adonisjs/inertia/react'
import { Button, Group, Modal, Stack, TextInput } from '@mantine/core'

export default function NewCurriculumModal({
  opened,
  onClose,
}: {
  opened: boolean
  onClose: () => void
}) {
  return (
    <Modal opened={opened} onClose={onClose} title="New curriculum" centered>
      <Form route="curricula.store" onSuccess={onClose}>
        {({ processing, errors }) => (
          <Stack gap="sm">
            <TextInput
              name="name"
              label="Curriculum name"
              placeholder="Learn to Swim"
              required
              data-autofocus
              error={errors.name}
            />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={processing}>
                Create curriculum
              </Button>
            </Group>
          </Stack>
        )}
      </Form>
    </Modal>
  )
}
