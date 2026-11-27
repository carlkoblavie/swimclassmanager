import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import {
  ActionIcon,
  Anchor,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import {
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import ClassLessons, {
  type ActivityOption,
  type Lesson,
} from '~/components/curriculum/class_lessons'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'

type SkillOption = { id: number; name: string; family: string }

type Neighbour = { placementId: number; code: string; name: string } | null

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: { id: number; name: string }
  stage: { id: number; num: number; name: string }
  placement: { id: number; code: string }
  curriculumClass: {
    id: number
    name: string
    durationMinutes: number
    mainObjective: string | null
    lessonMinutes: number
  }
  lessons: Lesson[]
  activityOptions: ActivityOption[]
  goals: { id: number; text: string }[]
  skills: SkillOption[]
  bank: SkillOption[]
  previous: Neighbour
  next: Neighbour
  prerequisites: { id: number; name: string; placementId: number | null; code: string | null }[]
  prerequisiteOptions: { id: number; name: string }[]
  usedIn: { curriculumId: number; curriculumName: string; placementId: number; code: string }[]
}>

function SectionLabel({ children }: { children: string }) {
  return (
    <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
      {children}
    </Text>
  )
}

function FactTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card withBorder radius="md" padding="md">
      <SectionLabel>{label}</SectionLabel>
      <Text fz={24} fw={700} lh={1.3}>
        {value}
      </Text>
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
    </Card>
  )
}

function NeighbourLink({
  neighbour,
  direction,
}: {
  neighbour: NonNullable<Neighbour>
  direction: 'previous' | 'next'
}) {
  return (
    <Card
      component={Link}
      href={urlFor('curriculum_placements.show', { id: neighbour.placementId })}
      withBorder
      radius="md"
      padding="sm"
      style={{ flex: 1 }}
    >
      <Group
        gap="xs"
        wrap="nowrap"
        justify={direction === 'next' ? 'flex-end' : 'flex-start'}
        ta={direction === 'next' ? 'right' : 'left'}
      >
        {direction === 'previous' && <IconChevronLeft size={16} />}
        <div>
          <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>
            {direction === 'previous' ? 'Previous' : 'Next'}
          </Text>
          <Text size="sm" fw={700}>
            {neighbour.code} {neighbour.name}
          </Text>
        </div>
        {direction === 'next' && <IconChevronRight size={16} />}
      </Group>
    </Card>
  )
}

export default function CurriculumClassPage({
  tree,
  curriculum,
  stage,
  placement,
  curriculumClass,
  lessons,
  activityOptions,
  goals,
  skills,
  bank,
  previous,
  next,
  prerequisites,
  prerequisiteOptions,
  usedIn,
}: PageProps) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [editingGoalId, setEditingGoalId] = useState<number | null>(null)
  const [skillQuery, setSkillQuery] = useState('')
  const skillMatches = skillQuery.trim()
    ? bank
        .filter((skill) => skill.name.toLowerCase().includes(skillQuery.trim().toLowerCase()))
        .slice(0, 8)
    : []
  const [prerequisiteQuery, setPrerequisiteQuery] = useState('')
  const prerequisiteMatches = prerequisiteQuery.trim()
    ? prerequisiteOptions
        .filter((option) =>
          option.name.toLowerCase().includes(prerequisiteQuery.trim().toLowerCase())
        )
        .slice(0, 8)
    : []
  const title = `${placement.code} ${curriculumClass.name}`

  return (
    <CurriculumShell
      tree={tree}
      selected={{ curriculumId: curriculum.id, stageId: stage.id, placementId: placement.id }}
      breadcrumbs={[
        { label: 'Curriculum', href: urlFor('curricula.index') },
        { label: curriculum.name, href: urlFor('curricula.show', { id: curriculum.id }) },
        {
          label: `Stage ${stage.num} · ${stage.name}`,
          href: urlFor('curriculum_stages.show', { id: stage.id }),
        },
        { label: title },
      ]}
    >
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Text size="xs" tt="uppercase" fw={800} c="blue" style={{ letterSpacing: 1.4 }}>
              Class
            </Text>
            <Title order={1}>{title}</Title>
            <Text c="dimmed">{curriculumClass.durationMinutes} min</Text>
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
              onClick={() => setRemoving(true)}
            >
              Remove from stage
            </Button>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 4 }}>
          <FactTile label="Duration" value={`${curriculumClass.durationMinutes} min`} />
          <FactTile
            label="Lessons"
            value={lessons.length === 1 ? '1 lesson' : `${lessons.length} lessons`}
            note={`${curriculumClass.lessonMinutes} min total`}
          />
          <FactTile label="Goals" value={String(goals.length)} />
          <FactTile label="Skills" value={String(skills.length)} />
        </SimpleGrid>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="xs">
            <SectionLabel>Main objective</SectionLabel>
            <Text size="sm" c={curriculumClass.mainObjective ? undefined : 'dimmed'}>
              {curriculumClass.mainObjective ?? 'Nothing written yet'}
            </Text>
          </Stack>
        </Paper>

        <ClassLessons
          classId={curriculumClass.id}
          lessons={lessons}
          activityOptions={activityOptions}
        />

        <Paper withBorder radius="md" p="lg">
          <Stack gap="sm">
            <SectionLabel>{`Assessment goals · ${goals.length}`}</SectionLabel>
            {goals.length === 0 && (
              <Text size="sm" c="dimmed">
                No goals yet
              </Text>
            )}
            {goals.map((goal, index) =>
              editingGoalId === goal.id ? (
                <Form
                  key={goal.id}
                  route="curriculum_class_goals.update"
                  routeParams={{ id: goal.id }}
                  onSuccess={() => setEditingGoalId(null)}
                >
                  {({ processing, errors }) => (
                    <Group gap="xs" align="flex-end" wrap="nowrap">
                      <TextInput
                        name="text"
                        label="Goal text"
                        defaultValue={goal.text}
                        required
                        error={errors.text}
                        style={{ flex: 1 }}
                      />
                      <Button type="submit" loading={processing}>
                        Save goal
                      </Button>
                      <Button variant="default" onClick={() => setEditingGoalId(null)}>
                        Cancel
                      </Button>
                    </Group>
                  )}
                </Form>
              ) : (
                <Group key={goal.id} justify="space-between" wrap="nowrap">
                  <Text size="sm">
                    <Text span c="dimmed">
                      {index + 1}.
                    </Text>{' '}
                    {goal.text}
                  </Text>
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={`Edit goal ${index + 1}`}
                      onClick={() => setEditingGoalId(goal.id)}
                    >
                      <IconPencil size={16} />
                    </ActionIcon>
                    <Form route="curriculum_class_goals.destroy" routeParams={{ id: goal.id }}>
                      <ActionIcon
                        type="submit"
                        variant="subtle"
                        color="red"
                        aria-label={`Delete goal ${index + 1}`}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Form>
                  </Group>
                </Group>
              )
            )}
            <Form
              route="curriculum_class_goals.store"
              routeParams={{ classId: curriculumClass.id }}
              resetOnSuccess
            >
              {({ processing, errors }) => (
                <Group gap="xs" align="flex-end" wrap="nowrap">
                  <TextInput
                    name="text"
                    label="New goal"
                    placeholder="What the learner should show"
                    error={errors.text}
                    style={{ flex: 1 }}
                  />
                  <Button type="submit" loading={processing} leftSection={<IconPlus size={16} />}>
                    Add goal
                  </Button>
                </Group>
              )}
            </Form>
          </Stack>
        </Paper>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="sm">
            <SectionLabel>{`Skills covered · ${skills.length}`}</SectionLabel>
            <div data-testid="covered-skills">
              <Stack gap="xs">
                {skills.length === 0 && (
                  <Text size="sm" c="dimmed">
                    No skills yet
                  </Text>
                )}
                {skills.map((skill) => (
                  <Group key={skill.id} justify="space-between" wrap="nowrap">
                    <Text size="sm">{skill.name}</Text>
                    <Form
                      route="curriculum_class_skills.destroy"
                      routeParams={{ classId: curriculumClass.id, id: skill.id }}
                    >
                      <ActionIcon
                        type="submit"
                        variant="subtle"
                        color="gray"
                        aria-label={`Remove ${skill.name}`}
                      >
                        <IconX size={16} />
                      </ActionIcon>
                    </Form>
                  </Group>
                ))}
              </Stack>
            </div>
            <TextInput
              label="Search skills"
              placeholder="Search the skill bank"
              value={skillQuery}
              onChange={(event) => setSkillQuery(event.currentTarget.value)}
            />
            {skillQuery.trim() && skillMatches.length === 0 && (
              <Text size="sm" c="dimmed">
                No matching skills
              </Text>
            )}
            {skillMatches.map((skill) => (
              <Form
                key={skill.id}
                route="curriculum_class_skills.store"
                routeParams={{ classId: curriculumClass.id }}
                onSuccess={() => setSkillQuery('')}
              >
                {({ processing }) => (
                  <>
                    <input type="hidden" name="skillBankSkillId" value={skill.id} />
                    <Button
                      type="submit"
                      variant="default"
                      fullWidth
                      justify="space-between"
                      loading={processing}
                      aria-label={`Add ${skill.name}`}
                      rightSection={<IconPlus size={16} />}
                    >
                      {skill.name}
                    </Button>
                  </>
                )}
              </Form>
            ))}
          </Stack>
        </Paper>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="sm">
            <SectionLabel>Pre-requisites</SectionLabel>
            <div data-testid="prerequisites">
              <Stack gap="xs">
                {prerequisites.length === 0 && (
                  <Text size="sm" c="dimmed">
                    No pre-requisite
                  </Text>
                )}
                {prerequisites.map((entry) => (
                  <Group key={entry.id} justify="space-between" wrap="nowrap">
                    {entry.placementId ? (
                      <Anchor
                        component={Link}
                        size="sm"
                        href={urlFor('curriculum_placements.show', { id: entry.placementId })}
                      >
                        {`${entry.code} ${entry.name}`}
                      </Anchor>
                    ) : (
                      <Text size="sm">
                        {entry.name}{' '}
                        <Text span size="xs" c="dimmed">
                          (not in this curriculum)
                        </Text>
                      </Text>
                    )}
                    <Form
                      route="curriculum_class_prerequisites.destroy"
                      routeParams={{ classId: curriculumClass.id, id: entry.id }}
                    >
                      <ActionIcon
                        type="submit"
                        variant="subtle"
                        color="gray"
                        aria-label={`Remove pre-requisite ${entry.name}`}
                      >
                        <IconX size={16} />
                      </ActionIcon>
                    </Form>
                  </Group>
                ))}
              </Stack>
            </div>
            <TextInput
              label="Search classes"
              placeholder="Search the class library"
              value={prerequisiteQuery}
              onChange={(event) => setPrerequisiteQuery(event.currentTarget.value)}
            />
            {prerequisiteQuery.trim() && prerequisiteMatches.length === 0 && (
              <Text size="sm" c="dimmed">
                No matching classes
              </Text>
            )}
            {prerequisiteMatches.map((option) => (
              <Form
                key={option.id}
                route="curriculum_class_prerequisites.store"
                routeParams={{ classId: curriculumClass.id }}
                onSuccess={() => setPrerequisiteQuery('')}
              >
                {({ processing }) => (
                  <>
                    <input type="hidden" name="prerequisiteClassId" value={option.id} />
                    <Button
                      type="submit"
                      variant="default"
                      fullWidth
                      justify="space-between"
                      loading={processing}
                      aria-label={`Add pre-requisite ${option.name}`}
                      rightSection={<IconPlus size={16} />}
                    >
                      {option.name}
                    </Button>
                  </>
                )}
              </Form>
            ))}
          </Stack>
        </Paper>

        <Paper withBorder radius="md" p="lg">
          <Stack gap="xs">
            <SectionLabel>Used in</SectionLabel>
            {usedIn.map((usage) => (
              <Text key={usage.placementId} size="sm">
                <Anchor
                  component={Link}
                  href={urlFor('curriculum_placements.show', { id: usage.placementId })}
                >
                  {`${usage.curriculumName} · ${usage.code}`}
                </Anchor>
              </Text>
            ))}
          </Stack>
        </Paper>

        <Group gap="md" grow align="stretch">
          {previous ? <NeighbourLink neighbour={previous} direction="previous" /> : <div />}
          {next ? <NeighbourLink neighbour={next} direction="next" /> : <div />}
        </Group>
      </Stack>

      <Modal opened={editing} onClose={() => setEditing(false)} title="Edit class" centered>
        <Form
          route="curriculum_classes.update"
          routeParams={{ id: curriculumClass.id }}
          onSuccess={() => setEditing(false)}
        >
          {({ processing, errors }) => (
            <Stack gap="sm">
              <Text size="xs" c="dimmed">
                This class is shared: changes show in every curriculum that uses it.
              </Text>
              <TextInput
                name="name"
                label="Name"
                defaultValue={curriculumClass.name}
                required
                error={errors.name}
              />
              <NumberInput
                name="durationMinutes"
                label="Duration (minutes)"
                defaultValue={curriculumClass.durationMinutes}
                min={1}
                max={600}
                required
                error={errors.durationMinutes}
              />
              <Textarea
                name="mainObjective"
                label="Main objective"
                defaultValue={curriculumClass.mainObjective ?? ''}
                autosize
                minRows={3}
                error={errors.mainObjective}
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
        opened={removing}
        onClose={() => setRemoving(false)}
        title="Remove from stage"
        centered
      >
        <Form route="curriculum_placements.destroy" routeParams={{ id: placement.id }}>
          {({ processing }) => (
            <Stack gap="sm">
              <Text size="sm">
                Remove {title} from stage {stage.num}? The class stays in the library.
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setRemoving(false)}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Remove
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>
    </CurriculumShell>
  )
}
