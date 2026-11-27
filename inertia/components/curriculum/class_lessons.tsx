import { useState, type CSSProperties } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Button, Group, Loader, TextInput } from '@mantine/core'
import type { StageAccent } from '~/components/curriculum/stage_accent'
import {
  addAction,
  classes,
  IconTile,
  PathIcon,
  paths,
  plural,
  ui,
} from '~/components/curriculum/curriculum_ui'

export type LessonActivity = { id: number; name: string; durationMinutes: number | null }
export type Lesson = { id: number; title: string; activities: LessonActivity[] }
export type ActivityOption = { id: number; name: string; category: string }

const iconButton: CSSProperties = {
  flex: 'none',
  display: 'flex',
  padding: 6,
  borderRadius: 7,
  border: 0,
  background: 'transparent',
  color: '#8592a6',
  cursor: 'pointer',
}

const quietInput: CSSProperties = {
  font: 'inherit',
  flex: 1,
  minWidth: 0,
  border: '1px dashed #cdd8e6',
  borderRadius: 8,
  padding: '7px 10px',
  fontSize: 13,
  background: '#fff',
  color: ui.ink,
  outline: 'none',
}

const pencil = 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4'

function MoveButton({
  route,
  id,
  direction,
  label,
  disabled,
}: {
  route: 'curriculum_class_lessons.update' | 'curriculum_lesson_activities.update'
  id: number
  direction: 'up' | 'down'
  label: string
  disabled: boolean
}) {
  return (
    <Form route={route} routeParams={{ id }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="move" value={direction === 'up' ? 'earlier' : 'later'} />
          <button
            type="submit"
            aria-label={label}
            disabled={disabled || processing}
            className={disabled ? undefined : classes.row}
            style={{
              ...iconButton,
              color: disabled ? '#d5dde8' : '#8592a6',
              cursor: disabled ? 'default' : 'pointer',
            }}
          >
            {processing ? (
              <Loader size={12} />
            ) : (
              <PathIcon
                d={direction === 'up' ? paths.chevronUp : paths.chevronDown}
                size={13}
                strokeWidth={2.2}
              />
            )}
          </button>
        </>
      )}
    </Form>
  )
}

function LessonActivities({
  lesson,
  activityOptions,
}: {
  lesson: Lesson
  activityOptions: ActivityOption[]
}) {
  const [query, setQuery] = useState('')
  const taken = new Set(lesson.activities.map((entry) => entry.name))
  const needle = query.trim().toLowerCase()
  const matches = needle
    ? activityOptions
        .filter((option) => !taken.has(option.name) && option.name.toLowerCase().includes(needle))
        .slice(0, 8)
    : []

  return (
    <div
      style={{
        margin: '4px 0 6px 32px',
        paddingLeft: 12,
        borderLeft: '1px solid #e6eef8',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div data-testid={`lesson-activities-${lesson.id}`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {lesson.activities.length === 0 && (
            <span style={{ fontSize: 12.5, color: ui.faint }}>No activities yet</span>
          )}
          {lesson.activities.map((entry, index) => (
            <div key={entry.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                <span style={{ color: ui.faint }}>{index + 1}.</span> <span>{entry.name}</span>
                {entry.durationMinutes ? (
                  <span style={{ fontSize: 12, color: ui.faint }}>
                    {` · ${entry.durationMinutes} min`}
                  </span>
                ) : null}
              </span>
              <MoveButton
                route="curriculum_lesson_activities.update"
                id={entry.id}
                direction="up"
                label={`Move activity up ${entry.name}`}
                disabled={index === 0}
              />
              <MoveButton
                route="curriculum_lesson_activities.update"
                id={entry.id}
                direction="down"
                label={`Move activity down ${entry.name}`}
                disabled={index === lesson.activities.length - 1}
              />
              <Form route="curriculum_lesson_activities.destroy" routeParams={{ id: entry.id }}>
                <button
                  type="submit"
                  aria-label={`Remove activity ${entry.name}`}
                  className={classes.danger}
                  style={iconButton}
                >
                  <PathIcon d={paths.close} size={11} strokeWidth={2.4} />
                </button>
              </Form>
            </div>
          ))}
        </div>
      </div>
      <input
        aria-label="Search activities"
        placeholder="+ Add activity from the bank"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        className={classes.quietInput}
        style={{ ...quietInput, flex: 'none' }}
      />
      {needle && matches.length === 0 && (
        <span style={{ fontSize: 12.5, color: ui.faint }}>No matching activities</span>
      )}
      {matches.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            border: `1px solid ${ui.border}`,
            borderRadius: 10,
            padding: 6,
            background: '#fff',
          }}
        >
          {matches.map((option) => (
            <Form
              key={option.id}
              route="curriculum_lesson_activities.store"
              routeParams={{ lessonId: lesson.id }}
              onSuccess={() => setQuery('')}
            >
              {({ processing }) => (
                <>
                  <input type="hidden" name="schoolActivityId" value={option.id} />
                  <button
                    type="submit"
                    disabled={processing}
                    aria-label={`Add activity ${option.name}`}
                    className={classes.row}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      border: 0,
                      background: 'transparent',
                      borderRadius: 7,
                      padding: '7px 9px',
                      fontSize: 13,
                      color: ui.ink,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {`${option.name} · ${option.category}`}
                    <PathIcon d={paths.plus} size={12} strokeWidth={2.6} color={ui.link} />
                  </button>
                </>
              )}
            </Form>
          ))}
        </div>
      )}
    </div>
  )
}

/** The class's lessons: numbered rows, each opening to its activities, then "Add lesson". */
export default function ClassLessons({
  classId,
  lessons,
  activityOptions,
  accent,
}: {
  classId: number
  lessons: Lesson[]
  activityOptions: ActivityOption[]
  accent: StageAccent
}) {
  const [openIds, setOpenIds] = useState<number[]>([])
  const [editingId, setEditingId] = useState<number | null>(null)

  function toggle(id: number) {
    setOpenIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
    )
  }

  return (
    <div style={{ padding: '16px 20px', borderTop: `1px solid ${ui.divider}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <PathIcon d={paths.stat.lessons} size={14} strokeWidth={2.1} color={ui.label} />
        <span style={{ fontSize: 14.5, fontWeight: 800 }}>
          {plural(lessons.length, 'lesson', 'lessons')}
        </span>
      </div>
      <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 5 }}>
        {lessons.map((lesson, index) => {
          const open = openIds.includes(lesson.id)
          return (
            <div key={lesson.id}>
              {editingId === lesson.id ? (
                <Form
                  route="curriculum_class_lessons.update"
                  routeParams={{ id: lesson.id }}
                  onSuccess={() => setEditingId(null)}
                >
                  {({ processing, errors }) => (
                    <Group gap="xs" align="flex-end" wrap="nowrap">
                      <TextInput
                        name="title"
                        label="Lesson title"
                        size="xs"
                        defaultValue={lesson.title}
                        required
                        error={errors.title}
                        style={{ flex: 1 }}
                      />
                      <Button type="submit" size="xs" loading={processing}>
                        Save lesson
                      </Button>
                      <Button size="xs" variant="default" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </Group>
                  )}
                </Form>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 10,
                    border: `1px solid ${ui.divider}`,
                    borderRadius: 9,
                    padding: '4px 6px 4px 8px',
                  }}
                >
                  <IconTile size={22} radius={11} bg={accent.tint} fg={accent.text} fontSize={10}>
                    {index + 1}
                  </IconTile>
                  <button
                    type="button"
                    aria-label={`${open ? 'Hide' : 'Show'} lesson ${index + 1}`}
                    aria-expanded={open}
                    onClick={() => toggle(lesson.id)}
                    className={classes.row}
                    style={{ ...iconButton, padding: 4 }}
                  >
                    <PathIcon
                      d={open ? paths.chevronDown : paths.chevronRight}
                      size={13}
                      strokeWidth={2.4}
                    />
                  </button>
                  <span
                    data-testid={`lesson-title-${index + 1}`}
                    style={{ flex: '1 1 140px', minWidth: 0, fontSize: 13, fontWeight: 600 }}
                  >
                    {lesson.title}
                  </span>
                  <span style={{ flex: 'none', fontSize: 11.5, color: ui.faint }}>
                    {plural(lesson.activities.length, 'activity', 'activities')}
                  </span>
                  <MoveButton
                    route="curriculum_class_lessons.update"
                    id={lesson.id}
                    direction="up"
                    label={`Move lesson ${index + 1} up`}
                    disabled={index === 0}
                  />
                  <MoveButton
                    route="curriculum_class_lessons.update"
                    id={lesson.id}
                    direction="down"
                    label={`Move lesson ${index + 1} down`}
                    disabled={index === lessons.length - 1}
                  />
                  <button
                    type="button"
                    aria-label={`Edit lesson ${index + 1}`}
                    onClick={() => setEditingId(lesson.id)}
                    className={classes.row}
                    style={iconButton}
                  >
                    <PathIcon d={pencil} size={12} strokeWidth={2.2} />
                  </button>
                  <Form route="curriculum_class_lessons.destroy" routeParams={{ id: lesson.id }}>
                    <button
                      type="submit"
                      aria-label={`Delete lesson ${index + 1}`}
                      className={classes.danger}
                      style={iconButton}
                    >
                      <PathIcon d={paths.close} size={12} strokeWidth={2.2} />
                    </button>
                  </Form>
                </div>
              )}
              {open && <LessonActivities lesson={lesson} activityOptions={activityOptions} />}
            </div>
          )
        })}
      </div>
      <Form route="curriculum_class_lessons.store" routeParams={{ classId }} resetOnSuccess>
        {({ processing, errors }) => (
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                name="title"
                aria-label="New lesson"
                placeholder="Lesson focus"
                className={classes.quietInput}
                style={quietInput}
              />
              <button type="submit" disabled={processing} className={classes.row} style={addAction}>
                <PathIcon d={paths.plus} size={12} strokeWidth={2.6} />
                Add lesson
              </button>
            </div>
            {errors.title && <span style={{ fontSize: 12, color: '#c92a2a' }}>{errors.title}</span>}
          </div>
        )}
      </Form>
    </div>
  )
}
