import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import {
  Anchor,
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
  UnstyledButton,
} from '@mantine/core'
import {
  IconAlertTriangle,
  IconChevronRight,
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
  warnings: {
    placementId: number
    code: string
    className: string
    prerequisiteName: string | null
    reason: 'placed_later' | 'missing' | 'no_skills'
  }[]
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

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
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

function warningText(warning: PageProps['warnings'][number]) {
  const who = `${warning.code} ${warning.className}`
  if (warning.reason === 'no_skills') {
    return `${who} has no skills yet`
  }
  if (warning.reason === 'missing') {
    return `${who} needs ${warning.prerequisiteName} first, but it is not in this curriculum`
  }
  return `${who} needs ${warning.prerequisiteName} first`
}

export default function CurriculumShow({ tree, curriculum, warnings, stats }: PageProps) {
  const warned = new Set(warnings.map((warning) => warning.placementId))
  const published = curriculum.status === 'published'
  const stages = tree.find((node) => node.id === curriculum.id)?.stages ?? []
  const [adding, setAdding] = useState(false)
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
          <Group gap="xs" wrap="nowrap" align="flex-start">
            <Form route="curricula.update" routeParams={{ id: curriculum.id }}>
              {({ processing }) => (
                <Stack gap={4} align="flex-end">
                  <input type="hidden" name="name" value={curriculum.name} />
                  <input type="hidden" name="status" value={published ? 'draft' : 'published'} />
                  <Button
                    type="submit"
                    loading={processing}
                    disabled={!published && warnings.length > 0}
                  >
                    {published ? 'Unpublish' : 'Publish'}
                  </Button>
                  {!published && warnings.length > 0 && (
                    <Text size="xs" c="dimmed">
                      {`Resolve ${plural(warnings.length, 'warning', 'warnings')} to publish.`}
                    </Text>
                  )}
                </Stack>
              )}
            </Form>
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
          <div data-testid="stat-lessons">
            <StatCard
              label="Lessons"
              value={stats.lessons}
              icon={<IconListDetails size={20} stroke={1.6} />}
            />
          </div>
          <div data-testid="stat-total-time">
            <StatCard
              label="Total time"
              value={formatMinutes(stats.totalMinutes)}
              icon={<IconClock size={20} stroke={1.6} />}
            />
          </div>
        </SimpleGrid>

        {warnings.length > 0 && (
          <Paper withBorder radius="md" p="lg" data-testid="warnings">
            <Stack gap="xs">
              <Group gap="xs">
                <IconAlertTriangle size={18} color="var(--mantine-color-yellow-7)" />
                <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
                  {`Warnings · ${warnings.length}`}
                </Text>
              </Group>
              {warnings.map((warning) => (
                <Anchor
                  key={`${warning.placementId}-${warning.reason}-${warning.prerequisiteName}`}
                  component={Link}
                  size="sm"
                  href={urlFor('curriculum_placements.show', { id: warning.placementId })}
                >
                  {warningText(warning)}
                </Anchor>
              ))}
            </Stack>
          </Paper>
        )}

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
            {stages.map((stage) => (
              <Card key={stage.id} withBorder radius="md" padding="md">
                <Stack gap="xs">
                  <UnstyledButton
                    component={Link}
                    href={urlFor('curriculum_stages.show', { id: stage.id })}
                  >
                    <Group justify="space-between" wrap="nowrap">
                      <Group gap="md" wrap="nowrap">
                        <Text size="xs" fw={800} c="blue" style={{ letterSpacing: 1.4 }}>
                          STAGE {stage.num}
                        </Text>
                        <Text fw={700}>{stage.name}</Text>
                      </Group>
                      <Group gap="xs" wrap="nowrap">
                        <Text size="sm" c="dimmed">
                          {stage.classCount === 0
                            ? 'No classes yet'
                            : `${stage.classCount} ${stage.classCount === 1 ? 'class' : 'classes'}`}
                        </Text>
                        <IconChevronRight size={16} />
                      </Group>
                    </Group>
                  </UnstyledButton>
                  {stage.classes.map((entry) => (
                    <UnstyledButton
                      key={entry.placementId}
                      component={Link}
                      href={urlFor('curriculum_placements.show', { id: entry.placementId })}
                      px="sm"
                      py={6}
                      style={{
                        borderRadius: 'var(--mantine-radius-md)',
                        border: '1px solid var(--mantine-color-gray-3)',
                      }}
                    >
                      <Group justify="space-between" wrap="nowrap">
                        <Text size="sm" fw={600}>
                          <Text span c="blue" fw={800}>
                            {entry.code}
                          </Text>{' '}
                          {entry.name}
                        </Text>
                        {warned.has(entry.placementId) && (
                          <IconAlertTriangle
                            size={16}
                            aria-label="Needs attention"
                            color="var(--mantine-color-yellow-7)"
                          />
                        )}
                        <Text size="xs" c="dimmed">
                          {plural(entry.lessonCount, 'lesson', 'lessons')}
                        </Text>
                      </Group>
                    </UnstyledButton>
                  ))}
                </Stack>
              </Card>
            ))}
            <Button
              variant="light"
              leftSection={<IconPlus size={16} />}
              w="fit-content"
              onClick={() => setAdding(true)}
            >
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
        opened={adding}
        onClose={() => setAdding(false)}
        title={`Add stage ${stats.stages + 1}`}
        centered
      >
        <Form
          route="curriculum_stages.store"
          routeParams={{ curriculumId: curriculum.id }}
          resetOnSuccess
          onSuccess={() => setAdding(false)}
        >
          {({ processing, errors }) => (
            <Stack gap="sm">
              <TextInput
                name="name"
                label="Stage name"
                placeholder="Water confidence"
                required
                data-autofocus
                error={errors.name}
              />
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Add stage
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
