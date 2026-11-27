import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import {
  Badge,
  Button,
  Card,
  Group,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import {
  IconClock,
  IconFlag,
  IconLayersSubtract,
  IconListDetails,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconSchool,
  IconTrash,
} from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import StatCard from '~/components/stat_card'

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: { id: number; name: string; description: string | null; status: string }
  stats: { stages: number; classes: number; lessons: number; totalMinutes: number }
}>

function formatMinutes(total: number) {
  if (total < 60) {
    return `${total} min`
  }
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`
}

function LadderEnd({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <Card withBorder radius="md" padding="md">
      <Group gap="sm" wrap="nowrap" align="flex-start">
        {icon}
        <div>
          <Text fw={800} size="sm">
            {title}
          </Text>
          <Text size="sm" c="dimmed">
            {text}
          </Text>
        </div>
      </Group>
    </Card>
  )
}

export default function CurriculumShow({ tree, curriculum, stats }: PageProps) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  return (
    <CurriculumShell
      tree={tree}
      selected={{ curriculumId: curriculum.id }}
      breadcrumbs={[
        { label: 'Curriculum', href: urlFor('curricula.index') },
        { label: curriculum.name },
      ]}
    >
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Group gap="sm">
              <Title order={1}>{curriculum.name}</Title>
              <Badge variant="light" color={curriculum.status === 'published' ? 'green' : 'gray'}>
                {curriculum.status === 'published' ? 'Published' : 'Draft'}
              </Badge>
            </Group>
            {curriculum.description && (
              <Text c="dimmed" size="sm" mt={4}>
                {curriculum.description}
              </Text>
            )}
          </div>
          <Group gap="xs" wrap="nowrap">
            <Button
              variant="default"
              leftSection={<IconPencil size={16} />}
              onClick={() => setEditing(true)}
            >
              Edit details
            </Button>
            <Button
              variant="light"
              color="red"
              leftSection={<IconTrash size={16} />}
              onClick={() => setDeleting(true)}
            >
              Delete
            </Button>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <StatCard
            label="Stages"
            value={stats.stages}
            icon={<IconLayersSubtract size={20} stroke={1.6} />}
          />
          <StatCard
            label="Classes"
            value={stats.classes}
            icon={<IconSchool size={20} stroke={1.6} />}
          />
          <StatCard
            label="Lessons"
            value={stats.lessons}
            icon={<IconListDetails size={20} stroke={1.6} />}
          />
          <StatCard
            label="Total time"
            value={formatMinutes(stats.totalMinutes)}
            icon={<IconClock size={20} stroke={1.6} />}
          />
        </SimpleGrid>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="md">
            <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
              Progression
            </Text>
            <LadderEnd
              icon={<IconPlayerPlay size={20} stroke={1.8} />}
              title="Entry"
              text="New learners start at stage 1"
            />
            <Button variant="light" leftSection={<IconPlus size={16} />} w="fit-content">
              Add stage {stats.stages + 1}
            </Button>
            <LadderEnd
              icon={<IconFlag size={20} stroke={1.8} />}
              title="Complete"
              text="Learners who clear the final class finish this curriculum"
            />
          </Stack>
        </Paper>
      </Stack>

      <Modal opened={editing} onClose={() => setEditing(false)} title="Edit curriculum" centered>
        <Form
          route="curricula.update"
          routeParams={{ id: curriculum.id }}
          onSuccess={() => setEditing(false)}
        >
          {({ processing, errors }) => (
            <Stack gap="sm">
              <TextInput
                name="name"
                label="Name"
                defaultValue={curriculum.name}
                required
                error={errors.name}
              />
              <Textarea
                name="description"
                label="Description"
                defaultValue={curriculum.description ?? ''}
                autosize
                minRows={3}
                error={errors.description}
              />
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Save changes
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>

      <Modal
        opened={deleting}
        onClose={() => setDeleting(false)}
        title="Delete curriculum"
        centered
      >
        <Form route="curricula.destroy" routeParams={{ id: curriculum.id }}>
          {({ processing }) => (
            <Stack gap="sm">
              <Text size="sm">
                Delete {curriculum.name}? Its stages and placements are removed. Library classes are
                kept.
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Delete curriculum
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>
    </CurriculumShell>
  )
}
