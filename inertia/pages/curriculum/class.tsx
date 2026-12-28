import { useState, type CSSProperties } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Link } from '@inertiajs/react'
import { Button, Group, Modal, Stack, Text, TextInput, VisuallyHidden } from '@mantine/core'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import ClassDrawer from '~/components/curriculum/class_drawer'
import FactStrip from '~/components/curriculum/fact_strip'
import SkillSearch, {
  MatchButton,
  MatchList,
  type SkillOption,
} from '~/components/curriculum/skill_search'
import {
  addAction,
  classes,
  iconButton,
  IconTile,
  Panel,
  PathIcon,
  paths,
  plural,
  quietInput,
  SmallLabel,
  textAction,
  stageTone,
  ui,
} from '~/components/curriculum/curriculum_ui'

type Neighbour = { placementId: number; code: string; name: string } | null

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  /** Curriculum, stage and placement are null when opened from the class library. */
  curriculum: { id: number; name: string } | null
  stage: { id: number; num: number; name: string } | null
  placement: { id: number; code: string } | null
  curriculumClass: {
    id: number
    name: string
    durationMinutes: number
    /** Lessons per cycle; null only for a class made before it was required. */
    lessonsCount: number | null
    mainObjective: string | null
  }
  goals: { id: number; text: string }[]
  skills: SkillOption[]
  /** The stage's skills this class doesn't cover yet, offered first. */
  stageSkills: SkillOption[]
  /** Every skill of the stage, covered or not (empty in the library). */
  stageSkillIds: number[]
  bank: SkillOption[]
  previous: Neighbour
  next: Neighbour
  prerequisites: { id: number; name: string; placementId: number | null; code: string | null }[]
  prerequisiteOptions: { id: number; name: string }[]
  usedIn: { curriculumId: number; curriculumName: string; placementId: number; code: string }[]
  /** Why the class can't be deleted, or null when it can. */
  deleteBlock: string | null
}>

const section: CSSProperties = { padding: '16px 20px', borderTop: `1px solid ${ui.divider}` }

function SectionHead({ icon, label, count }: { icon: string; label: string; count?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
      <PathIcon d={icon} size={13} strokeWidth={2.2} color="#6b7a90" />
      <SmallLabel size={10} color={ui.muted}>
        {label}
      </SmallLabel>
      {count && <span style={{ marginLeft: 'auto', fontSize: 12, color: ui.faint }}>{count}</span>}
    </div>
  )
}

/** Search results shown under a search box, each a button that adds the match. */
function NeighbourLink({
  neighbour,
  direction,
}: {
  neighbour: Neighbour
  direction: 'previous' | 'next'
}) {
  const isNext = direction === 'next'
  const box: CSSProperties = {
    background: '#fff',
    border: `1px solid ${ui.border}`,
    borderRadius: 13,
    padding: '12px 16px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: isNext ? 'flex-end' : 'flex-start',
    gap: 11,
    textAlign: isNext ? 'right' : 'left',
    textDecoration: 'none',
    color: ui.ink,
    minWidth: 0,
  }

  if (!neighbour) {
    return (
      <div style={{ ...box, opacity: 0.6, fontSize: 13, color: ui.faint }}>
        {isNext ? 'End of curriculum' : 'Start of curriculum'}
      </div>
    )
  }

  const chevron = (
    <PathIcon
      d={isNext ? paths.chevronRight : paths.chevronLeft}
      size={15}
      strokeWidth={2.4}
      color="#8592a6"
    />
  )
  return (
    <Link
      href={urlFor('curriculum_placements.show', { id: neighbour.placementId })}
      className={classes.card}
      style={box}
    >
      {!isNext && chevron}
      <div style={{ minWidth: 0 }}>
        <SmallLabel size={10} style={{ letterSpacing: '0.13em' }}>
          {isNext ? 'Next' : 'Previous'}
        </SmallLabel>
        <div
          style={{
            fontSize: 13.5,
            fontWeight: 700,
            marginTop: 2,
            lineHeight: 1.35,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {`${neighbour.code} ${neighbour.name}`}
        </div>
      </div>
      {isNext && chevron}
    </Link>
  )
}

/**
 * An editable number pill on the class: saves on Enter or when it loses focus after a change.
 * Out-of-range values and server errors show under it.
 */
function NumberPill({
  classId,
  field,
  value,
  unit,
  label,
  max,
  icon,
}: {
  classId: number
  field: 'durationMinutes' | 'lessonsCount'
  value: number | null
  unit: string
  label: string
  max: number
  icon: string
}) {
  return (
    <Form key={value ?? 'none'} route="curriculum_classes.update" routeParams={{ id: classId }}>
      {({ processing, errors }) => (
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label
            className={`${classes.pill} ${errors[field] ? classes.pillInvalid : ''}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              border: '1px solid #e2e8f0',
              borderRadius: 9,
              padding: '0 10px',
              background: '#fff',
              opacity: processing ? 0.6 : 1,
            }}
          >
            <PathIcon d={icon} size={13} strokeWidth={2.2} color="#8592a6" />
            <input
              name={field}
              type="number"
              min={1}
              max={max}
              required
              defaultValue={value ?? ''}
              placeholder="–"
              aria-label={label}
              aria-invalid={errors[field] ? true : undefined}
              aria-describedby={errors[field] ? `${field}-error` : undefined}
              className={classes.number}
              onBlur={(event) => {
                const input = event.currentTarget
                if (input.value === String(value ?? '')) {
                  return
                }
                if (!input.checkValidity()) {
                  input.reportValidity()
                  return
                }
                input.form?.requestSubmit()
              }}
              style={{
                width: 34,
                border: 0,
                outline: 'none',
                padding: '8px 0',
                fontSize: 13.5,
                fontWeight: 700,
                textAlign: 'right',
                background: 'transparent',
                color: ui.ink,
                MozAppearance: 'textfield',
              }}
            />
            <span style={{ fontSize: 12, color: ui.faint }}>{unit}</span>
          </label>
          {errors[field] && (
            <span
              id={`${field}-error`}
              role="alert"
              style={{ maxWidth: 160, fontSize: 12, color: '#c92a2a' }}
            >
              {errors[field]}
            </span>
          )}
        </div>
      )}
    </Form>
  )
}

export default function CurriculumClassPage({
  tree,
  curriculum,
  stage,
  placement,
  curriculumClass,
  goals,
  skills,
  stageSkills,
  stageSkillIds,
  bank,
  previous,
  next,
  prerequisites,
  prerequisiteOptions,
  usedIn,
  deleteBlock,
}: PageProps) {
  const inLibrary = placement === null
  const accent = stageTone
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editingGoalId, setEditingGoalId] = useState<number | null>(null)
  const [prerequisiteQuery, setPrerequisiteQuery] = useState('')
  const prerequisiteMatches = prerequisiteQuery.trim()
    ? prerequisiteOptions
        .filter((option) =>
          option.name.toLowerCase().includes(prerequisiteQuery.trim().toLowerCase())
        )
        .slice(0, 8)
    : []
  const title = placement ? `${placement.code} ${curriculumClass.name}` : curriculumClass.name
  const minutes = curriculumClass.durationMinutes

  return (
    <CurriculumShell
      tree={tree}
      selected={
        curriculum && stage && placement
          ? { curriculumId: curriculum.id, stageId: stage.id, placementId: placement.id }
          : { library: true }
      }
      breadcrumbs={
        curriculum && stage
          ? [
              { label: curriculum.name, href: urlFor('curricula.show', { id: curriculum.id }) },
              {
                label: `Stage ${stage.num} · ${stage.name}`,
                href: urlFor('curriculum_stages.show', { id: stage.id }),
              },
              { label: title },
            ]
          : [{ label: 'Class library', href: urlFor('curriculum_classes.index') }, { label: title }]
      }
    >
      <Panel>
        <div
          style={{
            padding: '18px 20px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          {placement && stage && (
            <IconTile size={46} radius={12} bg={accent.tint} fg={accent.text} fontSize={15} hidden>
              {placement.code}
            </IconTile>
          )}
          <div style={{ flex: 1, minWidth: 200 }}>
            <SmallLabel>
              {placement && stage
                ? `Class ${placement.code} · Stage ${stage.num} ${stage.name}`
                : 'Class library'}
            </SmallLabel>
            <h2
              style={{
                margin: '2px 0 0',
                fontSize: 21,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                lineHeight: 1.3,
                textWrap: 'pretty',
              }}
            >
              {placement && <VisuallyHidden>{`${placement.code} `}</VisuallyHidden>}
              {curriculumClass.name}
            </h2>
          </div>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 4 }}>
            <NumberPill
              classId={curriculumClass.id}
              field="durationMinutes"
              value={minutes}
              unit="min"
              label="Duration in minutes"
              max={600}
              icon={paths.clock}
            />
            <NumberPill
              classId={curriculumClass.id}
              field="lessonsCount"
              value={curriculumClass.lessonsCount}
              unit="lessons"
              label="Number of lessons per cycle"
              max={200}
              icon={paths.clock}
            />
            <button
              type="button"
              className={classes.row}
              style={{ ...textAction, marginLeft: 6 }}
              onClick={() => setEditing(true)}
            >
              Edit details
            </button>
            {placement && (
              <button
                type="button"
                aria-label="Remove from stage"
                className={classes.danger}
                style={textAction}
                onClick={() => setRemoving(true)}
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <FactStrip
          minWidth={150}
          facts={[
            { label: 'Duration', value: `${minutes} min`, note: 'per lesson' },
            { label: 'Goals', value: String(goals.length), note: 'goals set' },
            { label: 'Skills', value: String(skills.length), note: 'skills covered' },
          ]}
        />

        <div style={{ ...section, paddingBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <PathIcon d={paths.target} size={13} strokeWidth={2.2} color={ui.muted} />
            <SmallLabel size={10} color={ui.muted}>
              Main objective
            </SmallLabel>
          </div>
          <p
            style={{
              margin: '8px 0 0',
              fontSize: 17,
              fontWeight: curriculumClass.mainObjective ? 800 : 500,
              letterSpacing: '-0.015em',
              lineHeight: 1.35,
              color: curriculumClass.mainObjective ? ui.ink : ui.faint,
            }}
          >
            {curriculumClass.mainObjective ?? 'Nothing written yet'}
          </p>
        </div>

        <div style={{ ...section, padding: '12px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <SmallLabel size={10} color={ui.muted}>
              Entry
            </SmallLabel>
            <div
              data-testid="prerequisites"
              style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
            >
              {prerequisites.length === 0 && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <span
                    aria-hidden="true"
                    style={{ width: 8, height: 8, borderRadius: '50%', background: '#e3b36a' }}
                  />
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#8a5a14' }}>
                    No pre-requisite
                  </span>
                </span>
              )}
              {prerequisites.map((entry) => (
                <span
                  key={entry.id}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <span
                    aria-hidden="true"
                    style={{ width: 8, height: 8, borderRadius: '50%', background: '#9db7d6' }}
                  />
                  {inLibrary ? (
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: ui.body }}>
                      {`Completes ${entry.name}`}
                    </span>
                  ) : entry.placementId ? (
                    <Link
                      href={urlFor('curriculum_placements.show', { id: entry.placementId })}
                      className={classes.link}
                      style={{
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: '#3d6ea5',
                        textDecoration: 'none',
                      }}
                    >
                      {`Completes ${entry.code} ${entry.name}`}
                    </Link>
                  ) : (
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: ui.body }}>
                      {`Completes ${entry.name} `}
                      <span style={{ fontSize: 12, fontWeight: 500, color: ui.faint }}>
                        (not in this curriculum)
                      </span>
                    </span>
                  )}
                  <Form
                    route="curriculum_class_prerequisites.destroy"
                    routeParams={{ classId: curriculumClass.id, id: entry.id }}
                  >
                    <button
                      type="submit"
                      aria-label={`Remove pre-requisite ${entry.name}`}
                      className={classes.danger}
                      style={{ ...iconButton, padding: 4 }}
                    >
                      <PathIcon d={paths.close} size={10} strokeWidth={2.6} />
                    </button>
                  </Form>
                </span>
              ))}
            </div>
            <input
              aria-label="Search classes"
              placeholder="+ Add pre-requisite"
              value={prerequisiteQuery}
              onChange={(event) => setPrerequisiteQuery(event.currentTarget.value)}
              className={classes.quietInput}
              style={{
                ...quietInput,
                flex: 'none',
                width: 180,
                borderRadius: 20,
                padding: '5px 12px',
              }}
            />
          </div>
          {prerequisiteQuery.trim() && (
            <MatchList>
              {prerequisiteMatches.length === 0 && (
                <span style={{ fontSize: 13, color: ui.faint, padding: '6px 9px' }}>
                  No matching classes
                </span>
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
                      <MatchButton
                        label={option.name}
                        ariaLabel={`Add pre-requisite ${option.name}`}
                        processing={processing}
                      />
                    </>
                  )}
                </Form>
              ))}
            </MatchList>
          )}
        </div>

        <div
          style={{
            ...section,
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <SmallLabel size={10} color={ui.muted}>
            Used in
          </SmallLabel>
          {usedIn.length === 0 && <span style={{ fontSize: 13, color: ui.faint }}>Not placed</span>}
          {usedIn.map((usage) => (
            <Link
              key={usage.placementId}
              href={urlFor('curriculum_placements.show', { id: usage.placementId })}
              className={classes.link}
              style={{ fontSize: 13, fontWeight: 600, color: ui.link, textDecoration: 'none' }}
            >
              {`${usage.curriculumName} · ${usage.code}`}
            </Link>
          ))}
        </div>

        <div
          style={{
            ...section,
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className={deleteBlock ? undefined : classes.danger}
            style={{
              ...textAction,
              ...(deleteBlock ? { color: ui.faint, cursor: 'not-allowed' } : {}),
            }}
            disabled={deleteBlock !== null}
            onClick={() => setDeleting(true)}
          >
            Delete class
          </button>
          <span data-testid="delete-reason" style={{ fontSize: 13, color: ui.muted }}>
            {deleteBlock ?? 'Removes the class from the library.'}
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
            borderTop: `1px solid ${ui.divider}`,
          }}
        >
          <div
            style={{ padding: '16px 20px', borderRight: `1px solid ${ui.divider}`, minWidth: 0 }}
          >
            <SectionHead
              icon={paths.goals}
              label="Assessment goals"
              count={plural(goals.length, 'goal', 'goals')}
            />
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {goals.length === 0 && (
                <span style={{ fontSize: 13, color: ui.faint }}>No goals yet</span>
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
                          size="xs"
                          defaultValue={goal.text}
                          required
                          error={errors.text}
                          style={{ flex: 1 }}
                        />
                        <Button type="submit" size="xs" loading={processing}>
                          Save goal
                        </Button>
                        <Button size="xs" variant="default" onClick={() => setEditingGoalId(null)}>
                          Cancel
                        </Button>
                      </Group>
                    )}
                  </Form>
                ) : (
                  <div key={goal.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <IconTile size={26} radius={8} bg="#f1f5fa" fg={ui.label} fontSize={12}>
                      {index + 1}
                    </IconTile>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '4px 0',
                        fontSize: 13.5,
                        lineHeight: 1.4,
                      }}
                    >
                      {goal.text}
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit goal ${index + 1}`}
                      className={classes.row}
                      style={iconButton}
                      onClick={() => setEditingGoalId(goal.id)}
                    >
                      <PathIcon d={paths.pencil} size={12} strokeWidth={2.2} />
                    </button>
                    <Form route="curriculum_class_goals.destroy" routeParams={{ id: goal.id }}>
                      <button
                        type="submit"
                        aria-label={`Delete goal ${index + 1}`}
                        className={classes.danger}
                        style={iconButton}
                      >
                        <PathIcon d={paths.close} size={11} strokeWidth={2.4} />
                      </button>
                    </Form>
                  </div>
                )
              )}
            </div>
            <Form
              route="curriculum_class_goals.store"
              routeParams={{ classId: curriculumClass.id }}
              resetOnSuccess
            >
              {({ processing, errors }) => (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      name="text"
                      aria-label="New goal"
                      placeholder="To be able to…"
                      className={classes.quietInput}
                      style={quietInput}
                    />
                    <button
                      type="submit"
                      disabled={processing}
                      className={classes.row}
                      style={addAction}
                    >
                      <PathIcon d={paths.plus} size={12} strokeWidth={2.6} />
                      Add goal
                    </button>
                  </div>
                  {errors.text && (
                    <span style={{ fontSize: 12, color: '#c92a2a' }}>{errors.text}</span>
                  )}
                </div>
              )}
            </Form>
          </div>

          <div style={{ padding: '16px 20px', minWidth: 0 }}>
            <SectionHead
              icon={paths.star}
              label="Skills covered"
              count={`${skills.length} total`}
            />
            <div style={{ marginTop: 11 }}>
              <SkillSearch
                groups={[
                  {
                    label: 'From this stage',
                    skills: stageSkills,
                    testId: 'stage-skill-options',
                    showWhenEmpty: true,
                  },
                  { label: 'Other skills', skills: bank },
                ]}
                chips={
                  <div data-testid="covered-skills" style={{ display: 'contents' }}>
                    {skills.map((skill) => (
                      <span
                        key={skill.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                          border: '1px solid #e2e8f0',
                          background: ui.strip,
                          borderRadius: 20,
                          padding: '4px 5px 4px 12px',
                          fontSize: 13,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: '50%',
                            background: '#9db7d6',
                          }}
                        />
                        <span>{skill.name}</span>
                        <Form
                          route="curriculum_class_skills.destroy"
                          routeParams={{ classId: curriculumClass.id, id: skill.id }}
                        >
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
                    ))}
                  </div>
                }
                renderOption={(skill, done) => (
                  <Form
                    route="curriculum_class_skills.store"
                    routeParams={{ classId: curriculumClass.id }}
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
          </div>
        </div>
      </Panel>

      {!inLibrary && (
        <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <NeighbourLink neighbour={previous} direction="previous" />
          <NeighbourLink neighbour={next} direction="next" />
        </div>
      )}

      <ClassDrawer
        // Remounted on open, so it starts from the class as saved.
        key={editing ? 'editing' : 'closed'}
        mode="edit"
        opened={editing}
        onClose={() => setEditing(false)}
        classId={curriculumClass.id}
        initial={{
          name: curriculumClass.name,
          durationMinutes: curriculumClass.durationMinutes,
          lessonsCount: curriculumClass.lessonsCount,
          mainObjective: curriculumClass.mainObjective ?? '',
          goals: goals.map((goal) => goal.text),
          skillIds: skills.map((skill) => skill.id),
          prerequisiteIds: prerequisites.map((entry) => entry.id),
        }}
        stageSkills={[...skills, ...stageSkills].filter((skill) =>
          stageSkillIds.includes(skill.id)
        )}
        bank={[...skills, ...bank].filter((skill) => !stageSkillIds.includes(skill.id))}
        classOptions={[...prerequisites, ...prerequisiteOptions]
          .map((entry) => ({ id: entry.id, name: entry.name }))
          .toSorted((a, b) => a.name.localeCompare(b.name))}
      />

      <Modal opened={deleting} onClose={() => setDeleting(false)} title="Delete class" centered>
        <Form route="curriculum_classes.destroy" routeParams={{ id: curriculumClass.id }}>
          {({ processing }) => (
            <Stack gap="sm">
              <Text size="sm">
                Delete {title} from the library? Its goals, skills and prerequisite links are
                deleted with it.
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  Delete
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      </Modal>

      {placement && stage && (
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
      )}
    </CurriculumShell>
  )
}
