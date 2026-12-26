import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import { Badge, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import FactStrip from '~/components/curriculum/fact_strip'
import ProgressionLadder from '~/components/curriculum/progression_ladder'
import {
  classes,
  curriculumIcon,
  IconTile,
  Panel,
  PathIcon,
  paths,
  plural,
  SmallLabel,
  textAction,
  ui,
} from '~/components/curriculum/curriculum_ui'

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: {
    id: number
    ordinal: number
    name: string
    description: string | null
    status: string
  }
  warnings: {
    placementId: number
    code: string
    className: string
    prerequisiteName: string | null
    reason: 'placed_later' | 'missing' | 'no_skills'
  }[]
  stats: { stages: number; classes: number; skills: number; goals: number }
}>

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

function MoveCurriculum({
  id,
  move,
  disabled,
}: {
  id: number
  move: 'earlier' | 'later'
  disabled: boolean
}) {
  return (
    <Form route="curricula.update" routeParams={{ id }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="move" value={move} />
          <button
            type="submit"
            disabled={disabled || processing}
            className={disabled ? undefined : classes.row}
            style={{
              ...textAction,
              color: disabled ? '#b8c3d1' : ui.label,
              cursor: disabled ? 'default' : 'pointer',
            }}
          >
            {move === 'earlier' ? 'Move earlier' : 'Move later'}
          </button>
        </>
      )}
    </Form>
  )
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
      breadcrumbs={[{ label: curriculum.name }]}
    >
      <Panel>
        <div
          style={{
            padding: '20px 22px 16px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 15,
            flexWrap: 'wrap',
          }}
        >
          <IconTile size={46} radius={13} bg={ui.tile} fg="#5c6b82">
            <PathIcon
              d={curriculumIcon(Math.max(curriculum.ordinal - 1, 0))}
              size={22}
              strokeWidth={1.9}
            />
          </IconTile>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <Group gap={8}>
              <SmallLabel>{`Curriculum ${curriculum.ordinal}`}</SmallLabel>
              <Badge size="xs" variant="light" color={published ? 'green' : 'gray'}>
                {published ? 'Published' : 'Draft'}
              </Badge>
            </Group>
            <h2
              style={{
                margin: '3px 0 0',
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '-0.022em',
                lineHeight: 1.3,
              }}
            >
              {curriculum.name}
            </h2>
            <Text
              mt={2}
              style={{
                fontSize: 13.5,
                lineHeight: 1.45,
                color: curriculum.description ? ui.muted : ui.faint,
              }}
            >
              {curriculum.description ?? 'What this curriculum sets out to achieve'}
            </Text>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 4 }}>
            <Form route="curricula.update" routeParams={{ id: curriculum.id }}>
              {({ processing }) => (
                <Stack gap={4} align="flex-end">
                  <input type="hidden" name="name" value={curriculum.name} />
                  <input type="hidden" name="status" value={published ? 'draft' : 'published'} />
                  <Button
                    type="submit"
                    size="xs"
                    radius="md"
                    variant={published ? 'default' : 'filled'}
                    loading={processing}
                    disabled={!published && warnings.length > 0}
                  >
                    {published ? 'Unpublish' : 'Publish'}
                  </Button>
                  {!published && warnings.length > 0 && (
                    <span style={{ fontSize: 11.5, color: ui.faint }}>
                      {`Resolve ${plural(warnings.length, 'warning', 'warnings')} to publish.`}
                    </span>
                  )}
                </Stack>
              )}
            </Form>
            <button
              type="button"
              className={classes.row}
              style={textAction}
              onClick={() => setEditing(true)}
            >
              Edit details
            </button>
            <MoveCurriculum id={curriculum.id} move="earlier" disabled={curriculum.ordinal <= 1} />
            <MoveCurriculum
              id={curriculum.id}
              move="later"
              disabled={curriculum.ordinal >= tree.length}
            />
            <button
              type="button"
              className={classes.danger}
              style={textAction}
              onClick={() => setDeleting(true)}
            >
              Delete
            </button>
          </div>
        </div>
        <FactStrip
          facts={[
            {
              label: 'Stages',
              value: stats.stages,
              icon: paths.stat.stages,
              testId: 'stat-stages',
            },
            {
              label: 'Classes',
              value: stats.classes,
              icon: paths.stat.classes,
              testId: 'stat-classes',
            },
            {
              label: 'Skills',
              value: stats.skills,
              icon: paths.stat.skills,
              testId: 'stat-skills',
            },
            {
              label: 'Goals',
              value: stats.goals,
              icon: paths.stat.goals,
              testId: 'stat-goals',
            },
          ]}
        />
      </Panel>

      {warnings.length > 0 && (
        <Panel
          testId="warnings"
          style={{
            marginTop: 14,
            padding: '14px 20px',
            background: '#fffbeb',
            borderColor: '#fde68a',
          }}
        >
          <Group gap={8} mb={6}>
            <IconAlertTriangle size={15} color="#b45309" aria-hidden="true" />
            <SmallLabel color="#92400e" size={10}>{`Warnings · ${warnings.length}`}</SmallLabel>
          </Group>
          <Stack gap={4}>
            {warnings.map((warning) => (
              <Link
                key={`${warning.placementId}-${warning.reason}-${warning.prerequisiteName}`}
                href={urlFor('curriculum_placements.show', { id: warning.placementId })}
                className={classes.link}
                style={{ fontSize: 13, fontWeight: 600, color: '#92400e', textDecoration: 'none' }}
              >
                {warningText(warning)}
              </Link>
            ))}
          </Stack>
        </Panel>
      )}

      <div
        style={{
          marginTop: 22,
          display: 'flex',
          alignItems: 'baseline',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <SmallLabel size={11} color={ui.label}>
          Progression
        </SmallLabel>
        <span style={{ fontSize: 12.5, color: ui.faint }}>
          Learners work down through each stage, and each class within it, in order
        </span>
      </div>
      <div style={{ marginTop: 14 }}>
        <ProgressionLadder stages={stages} warned={warned} onAddStage={() => setAdding(true)} />
      </div>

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
