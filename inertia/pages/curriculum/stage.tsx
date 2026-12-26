import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import { Badge, Button, Group, Loader, Modal, Stack, Text, VisuallyHidden } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import ClassDrawer, { type LibraryClass } from '~/components/curriculum/class_drawer'
import StageInstructorsModal, { stageInstructorSummary } from '~/components/stage_instructors_modal'
import type { Data } from '@generated/data'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import SkillSearch, { MatchButton, type SkillOption } from '~/components/curriculum/skill_search'
import {
  classes,
  iconButton,
  IconTile,
  Panel,
  PathIcon,
  paths,
  plural,
  SmallLabel,
  stageIcon,
  textAction,
  stageTone,
  ui,
} from '~/components/curriculum/curriculum_ui'

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  curriculum: { id: number; name: string }
  stage: { id: number; name: string; num: number; total: number }
  placements: {
    id: number
    code: string
    name: string
    mainObjective: string | null
    durationMinutes: number
    goalCount: number
    skillCount: number
  }[]
  library: LibraryClass[]
  classOptions: { id: number; name: string }[]
  /** The active school's staffing of the stage; null for those who don't staff stages. */
  staffing: {
    instructors: { type: 'membership' | 'invitation'; id: number; role: number; label: string }[]
    /** How many Level stages are built from this stage. */
    levelCount: number
    /** True when those Level stages are staffed differently. */
    mixed: boolean
  } | null
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  /** "Skills to cover": `covered` once a class placed in this stage has the skill. */
  stageSkills: (SkillOption & { covered: boolean })[]
  bank: SkillOption[]
  nextCode: string
  warnings: { placementId: number; code: string; className: string }[]
}>

function PlacementMove({
  id,
  label,
  direction,
  disabled,
}: {
  id: number
  label: string
  direction: 'up' | 'down'
  disabled: boolean
}) {
  return (
    <Form route="curriculum_placements.update" routeParams={{ id }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="move" value={direction} />
          <button
            type="submit"
            aria-label={`Move ${label} ${direction}`}
            disabled={disabled || processing}
            className={disabled ? undefined : classes.row}
            style={{
              display: 'flex',
              padding: 6,
              borderRadius: 7,
              border: 0,
              background: 'transparent',
              color: disabled ? '#d5dde8' : ui.muted,
              cursor: disabled ? 'default' : 'pointer',
            }}
          >
            {processing ? (
              <Loader size={14} />
            ) : (
              <PathIcon
                d={direction === 'up' ? paths.chevronUp : paths.chevronDown}
                strokeWidth={2.2}
              />
            )}
          </button>
        </>
      )}
    </Form>
  )
}

function MoveButton({
  stageId,
  move,
  disabled,
}: {
  stageId: number
  move: 'earlier' | 'later'
  disabled: boolean
}) {
  return (
    <Form route="curriculum_stages.update" routeParams={{ id: stageId }}>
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

const covered = '#2b8a3e'

function StageSkillChip({
  stageId,
  skill,
}: {
  stageId: number
  skill: SkillOption & { covered: boolean }
}) {
  return (
    <span
      data-testid="stage-skill"
      data-covered={skill.covered ? 'true' : 'false'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        border: `1px solid ${skill.covered ? '#cfe8d5' : '#e2e8f0'}`,
        background: skill.covered ? '#f3faf4' : ui.strip,
        borderRadius: 20,
        padding: '4px 5px 4px 9px',
        fontSize: 13,
      }}
    >
      {skill.covered ? (
        <span
          aria-hidden="true"
          style={{
            width: 15,
            height: 15,
            flex: 'none',
            borderRadius: '50%',
            background: covered,
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <PathIcon d="M5 12.5l4.5 4.5L19 7.5" size={10} strokeWidth={3.2} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          style={{
            width: 15,
            height: 15,
            flex: 'none',
            borderRadius: '50%',
            border: '1.5px solid #b8c3d1',
            boxSizing: 'border-box',
          }}
        />
      )}
      <span>{skill.name}</span>
      <VisuallyHidden>
        {skill.covered ? ', covered by a class' : ', not covered yet'}
      </VisuallyHidden>
      <Form route="curriculum_stage_skills.destroy" routeParams={{ stageId, id: skill.id }}>
        <button
          type="submit"
          aria-label={`Remove ${skill.name}`}
          className={classes.danger}
          style={{ ...iconButton, padding: 4, borderRadius: '50%' }}
        >
          <PathIcon d={paths.close} size={10} strokeWidth={2.6} />
        </button>
      </Form>
    </span>
  )
}

export default function CurriculumStagePage({
  tree,
  curriculum,
  stage,
  placements,
  library,
  classOptions,
  staffing,
  instructorOptions,
  pendingInstructorOptions,
  stageSkills,
  bank,
  nextCode,
  warnings,
}: PageProps) {
  const [staffingOpen, setStaffingOpen] = useState(false)
  const coveredCount = stageSkills.filter((skill) => skill.covered).length
  const warned = new Set(warnings.map((warning) => warning.placementId))
  const accent = stageTone
  const [deleting, setDeleting] = useState(false)
  const [adding, setAdding] = useState(false)

  return (
    <CurriculumShell
      tree={tree}
      selected={{ curriculumId: curriculum.id, stageId: stage.id }}
      breadcrumbs={[
        { label: curriculum.name, href: urlFor('curricula.show', { id: curriculum.id }) },
        { label: `Stage ${stage.num} · ${stage.name}` },
      ]}
    >
      <Panel
        style={{
          padding: '18px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <IconTile size={44} radius={12} bg={ui.tile} fg="#5c6b82">
          <PathIcon d={stageIcon(stage.num)} size={20} />
        </IconTile>
        <div style={{ flex: 1, minWidth: 200 }}>
          <SmallLabel>
            <span style={{ color: accent.text }}>{`Stage ${stage.num}`}</span>
            {` of ${stage.total}`}
          </SmallLabel>
          <h2
            style={{
              margin: '2px 0 0',
              fontSize: 21,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              lineHeight: 1.3,
            }}
          >
            {stage.name}
          </h2>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
          <MoveButton stageId={stage.id} move="earlier" disabled={stage.num <= 1} />
          <MoveButton stageId={stage.id} move="later" disabled={stage.num >= stage.total} />
          <button
            type="button"
            className={classes.danger}
            style={textAction}
            onClick={() => setDeleting(true)}
          >
            Delete
          </button>
        </div>
      </Panel>

      {staffing && (
        <Panel testId="stage-instructors" style={{ marginTop: 14, padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <SmallLabel size={10} color={ui.muted}>
                Instructors at this school
              </SmallLabel>
              <p style={{ margin: '4px 0 0', fontSize: 13.5, color: ui.ink }}>
                {stageInstructorSummary(staffing.instructors)}
              </p>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: ui.faint }}>
                {staffing.levelCount === 0
                  ? 'No Level uses this stage yet. Link the curriculum to a Level in Programs first.'
                  : staffing.mixed
                    ? `Its ${staffing.levelCount} Levels are staffed differently. Saving sets them all to the same.`
                    : `Applies to ${plural(staffing.levelCount, 'Level', 'Levels')} built from this stage, and their classes and lessons.`}
              </p>
            </div>
            {staffing.levelCount > 0 && (
              <button
                type="button"
                className={classes.row}
                style={textAction}
                onClick={() => setStaffingOpen(true)}
              >
                Manage instructors
              </button>
            )}
          </div>
          <StageInstructorsModal
            opened={staffingOpen}
            stageId={stage.id}
            stageName={stage.name}
            current={staffing.instructors}
            instructorOptions={instructorOptions}
            pendingInstructorOptions={pendingInstructorOptions}
            onClose={() => setStaffingOpen(false)}
          />
        </Panel>
      )}

      <Panel testId="stage-skills" style={{ marginTop: 14, padding: '16px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <PathIcon d={paths.star} size={13} strokeWidth={2.2} color="#6b7a90" />
          <SmallLabel size={10} color={ui.muted}>
            Skills to cover
          </SmallLabel>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: ui.faint }}>
            {stageSkills.length === 0
              ? 'None yet'
              : `${coveredCount} of ${stageSkills.length} covered`}
          </span>
        </div>
        {stageSkills.length === 0 && (
          <p style={{ margin: '8px 0 0', fontSize: 12.5, color: ui.faint }}>
            The skills this stage&apos;s classes should cover between them. Each is ticked once a
            class here has it.
          </p>
        )}
        <div style={{ marginTop: 11 }}>
          <SkillSearch
            groups={[{ label: 'Skill Bank', skills: bank }]}
            chips={stageSkills.map((skill) => (
              <StageSkillChip key={skill.id} stageId={stage.id} skill={skill} />
            ))}
            renderOption={(skill, done) => (
              <Form
                route="curriculum_stage_skills.store"
                routeParams={{ stageId: stage.id }}
                onSuccess={done}
              >
                {({ processing }) => (
                  <>
                    <input type="hidden" name="skillBankSkillId" value={skill.id} />
                    <MatchButton
                      label={skill.name}
                      ariaLabel={`Add ${skill.name}`}
                      processing={processing}
                    />
                  </>
                )}
              </Form>
            )}
          />
        </div>
      </Panel>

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
          Classes in order
        </SmallLabel>
        <span style={{ fontSize: 12.5, color: ui.faint }}>
          {`${plural(placements.length, 'class', 'classes')} · each builds on the one before`}
        </span>
      </div>

      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {placements.length === 0 && (
          <span style={{ fontSize: 13, color: ui.faint, padding: '4px 2px' }}>No classes yet</span>
        )}
        {placements.map((entry, index) => (
          <div
            key={entry.id}
            className={classes.card}
            style={{
              background: '#fff',
              border: `1px solid ${ui.border}`,
              borderRadius: 14,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 14,
              padding: '14px 14px 14px 18px',
            }}
          >
            <IconTile size={38} radius={11} bg={accent.tint} fg={accent.text} fontSize={13} hidden>
              {entry.code}
            </IconTile>
            <div style={{ flex: '1 1 12rem', minWidth: 0, overflowWrap: 'anywhere' }}>
              <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.35, textWrap: 'pretty' }}>
                <VisuallyHidden>{`${entry.code} `}</VisuallyHidden>
                {entry.name}
              </div>
              {warned.has(entry.id) && (
                <Badge
                  data-testid="placement-warning"
                  color="yellow"
                  variant="light"
                  leftSection={<IconAlertTriangle size={12} />}
                  mt={4}
                >
                  Needs attention
                </Badge>
              )}
              <div
                style={{
                  fontSize: 12.5,
                  color: entry.mainObjective ? ui.muted : ui.faint,
                  marginTop: 2,
                }}
              >
                {entry.mainObjective || 'No objective set'}
              </div>
              <div style={{ fontSize: 11.5, color: ui.faint, marginTop: 5 }}>
                {`${entry.durationMinutes} min · ${plural(entry.goalCount, 'goal', 'goals')} · ${plural(entry.skillCount, 'skill', 'skills')}`}
              </div>
            </div>
            <div style={{ flex: 'none', display: 'flex', gap: 1 }}>
              <PlacementMove
                id={entry.id}
                label={`${entry.code} ${entry.name}`}
                direction="up"
                disabled={index === 0}
              />
              <PlacementMove
                id={entry.id}
                label={`${entry.code} ${entry.name}`}
                direction="down"
                disabled={index === placements.length - 1}
              />
            </div>
            <Link
              href={urlFor('curriculum_placements.show', { id: entry.id })}
              className={classes.row}
              style={{
                flex: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12.5,
                fontWeight: 700,
                color: ui.link,
                padding: '7px 10px',
                borderRadius: 8,
                textDecoration: 'none',
              }}
            >
              Open
              <PathIcon d={paths.chevronRight} size={12} strokeWidth={2.6} />
            </Link>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={classes.dashed}
          style={{
            border: '1.5px dashed #d9e2ec',
            borderRadius: 14,
            padding: '14px 18px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            color: ui.link,
            background: 'transparent',
            fontSize: 13.5,
            fontWeight: 700,
          }}
        >
          <PathIcon d={paths.plus} size={14} strokeWidth={2.6} />
          {`Add class ${nextCode}`}
        </button>
      </div>

      <ClassDrawer
        mode="add"
        opened={adding}
        onClose={() => setAdding(false)}
        stageId={stage.id}
        code={nextCode}
        library={library}
        stageSkills={stageSkills}
        bank={bank}
        classOptions={classOptions}
      />

      <Modal opened={deleting} onClose={() => setDeleting(false)} title="Delete stage" centered>
        <Form route="curriculum_stages.destroy" routeParams={{ id: stage.id }}>
          {({ processing }) => (
            <Stack gap="sm">
              <Text size="sm">
                Delete {stage.name}? Its placements are removed. Library classes are kept.
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Delete stage
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>
    </CurriculumShell>
  )
}
