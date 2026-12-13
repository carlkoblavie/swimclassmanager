import { useState } from 'react'
import { Form, Link } from '@adonisjs/inertia/react'
import {
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  NumberInput,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core'
import type { Data } from '@generated/data'
import type { LevelClassRow } from '~/types'
import { Guard } from '~/utils/permissions'
import { curriculumLinkLabel } from '~/components/curriculum_stage_checklist'
import LevelCurriculumPanel from '~/components/level_curriculum_panel'
import type {
  LevelCurriculumLink,
  LevelCurriculumOption,
} from '~/components/level_curriculum_panel'
import StageClassRow from '~/components/stage_class_row'
import { programsHref } from '~/components/programs/programs_href'
import StageBlock, {
  ClassCard,
  StageHeading,
  type ScheduleContext,
} from '~/components/programs/stage_block'

/**
 * A Level's header as the Programs page showed it: name, age group, audience, availability,
 * this school's fee and the selected term's lesson count, and its curriculum.
 */
export function LevelSummary({
  level,
  lessonCount,
  href,
  title = false,
}: {
  level: Data.Level
  // The selected term's lessons: the Level's lesson cap is per term.
  lessonCount: number
  // Opens the Level; omitted when it is the page itself.
  href?: string
  // The page's own heading rather than a row in a list.
  title?: boolean
}) {
  return (
    <div>
      <Group gap="xs" wrap="wrap">
        {href ? (
          <Anchor component={Link} href={href} fw={800} c="aqua.8">
            {level.name}
          </Anchor>
        ) : title ? (
          <Title order={2} fz="h3" c="aqua.8">
            {level.name}
          </Title>
        ) : (
          <Text fw={800} c="aqua.8">
            {level.name}
          </Text>
        )}
        <Badge variant="light" size="sm">
          {level.ageGroup}
        </Badge>
        <Badge variant="light" color="gray" size="sm">
          {level.audience === 'adult' ? 'Adults' : 'Children'}
        </Badge>
        {level.available ? (
          <Badge variant="light" color="green" size="sm">
            Available
          </Badge>
        ) : (
          <Badge variant="light" color="red" size="sm">
            Unavailable
          </Badge>
        )}
      </Group>

      <Text size="sm" c="dimmed" mt="xs" maw="80ch">
        {level.description}
      </Text>
      <Text fw={800} mt="xs">
        {typeof level.capacity === 'number' && (
          <Text span size="sm" fw={600} c="dimmed">
            Capacity {level.capacity} ·{' '}
          </Text>
        )}
        {level.fee.formatted}
        {typeof level.classesCount === 'number' && (
          <Text span size="sm" fw={600} c="dimmed">
            {' '}
            · {lessonCount} of {level.classesCount} lessons generated
          </Text>
        )}
      </Text>
      <Text size="sm" c="dimmed" mt={4}>
        {level.curriculum && level.stageCount
          ? curriculumLinkLabel(
              level.curriculum.name,
              level.stageCount,
              level.curriculum.stageCount
            )
          : 'No curriculum yet'}
      </Text>
    </div>
  )
}

/** This school's fee and availability for a Level (program managers). */
function LevelSettings({ level, termId }: { level: Data.Level; termId: number | null }) {
  // An empty fee falls back to the Level's default fee.
  const overridden = level.fee.raw !== level.defaultFee.raw
  const [fee, setFee] = useState<string | number>(overridden ? level.fee.raw / 100 : '')
  const [available, setAvailable] = useState(level.available)

  return (
    <Card withBorder shadow="none" padding="md">
      <Form route="level_settings.update" routeParams={{ id: level.id }}>
        {({ errors, processing }) => (
          <Stack gap="sm" align="flex-start">
            <Text size="xs" tt="uppercase" c="dimmed" fw={700}>
              Level settings
            </Text>
            {termId !== null && <input type="hidden" name="termId" value={termId} />}
            <Group align="flex-end" gap="xl" wrap="wrap">
              <NumberInput
                label="Your fee (GHS)"
                name="fee"
                description={`Leave empty for the default, ${level.defaultFee.formatted}`}
                value={fee}
                onChange={setFee}
                min={0}
                decimalScale={2}
                error={errors.fee}
                w={220}
              />
              <Switch
                label="Available to your school"
                checked={available}
                onChange={(event) => setAvailable(event.currentTarget.checked)}
              />
              <input type="hidden" name="available" value={available ? 'true' : 'false'} />
            </Group>
            <Button type="submit" size="xs" loading={processing}>
              Save settings
            </Button>
          </Stack>
        )}
      </Form>
    </Card>
  )
}

/**
 * The right pane for a selected Level, stage or class. The Level: its header, (program
 * managers) its settings and curriculum link, then its classes as cards under plain stage
 * headings. A stage: its instructors and its class cards. A class: its curriculum details
 * and Schedule lessons.
 */
export default function LevelPane({
  pane,
  level,
  classes,
  stageRows,
  lessonCount,
  schedule,
  termId,
  instructorOptions,
  pendingInstructorOptions,
  curriculumLink,
  curriculumOptions,
  stageId,
}: {
  pane: 'level' | 'stage' | 'class'
  level: Data.Level
  classes: Data.SwimmingClass[]
  // Curriculum classes per Level stage, narrowed by the server to the selection.
  stageRows: Record<number, LevelClassRow[]>
  lessonCount: number
  schedule: ScheduleContext
  termId: number | null
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  // Sent to program managers only.
  curriculumLink: LevelCurriculumLink | null
  curriculumOptions: LevelCurriculumOption[]
  stageId?: number
}) {
  // The server sends only the selected term's live (not cancelled) instances.
  const instances = new Map(
    classes.map((swimmingClass) => [swimmingClass.curriculumClassId, swimmingClass])
  )
  const linked = level.curriculum !== null && level.curriculum !== undefined
  const classHref = (row: LevelClassRow) =>
    programsHref({ levelId: level.id, classId: row.curriculumClassId }, termId)

  if (pane === 'class') {
    // Until the class pane lands: the class's curriculum details and Schedule lessons.
    const entry = level.stages
      .map((stage) => ({ stage, row: stageRows[stage.id]?.[0] }))
      .find((candidate) => candidate.row !== undefined)
    if (!entry?.row) {
      return (
        <Text size="sm" c="dimmed">
          This class is not in this Level&apos;s stages.
        </Text>
      )
    }
    return (
      <StageClassRow
        row={entry.row}
        levelId={level.id}
        swimmingClass={instances.get(entry.row.curriculumClassId)}
        term={schedule.term}
        canSchedule={
          schedule.leadStageIds === null || schedule.leadStageIds.includes(entry.stage.id)
        }
      />
    )
  }

  if (pane === 'stage') {
    const stage = level.stages.find((entry) => entry.id === stageId)
    return stage ? (
      <StageBlock
        stage={stage}
        levelId={level.id}
        linked={linked}
        rows={stageRows[stage.id] ?? []}
        instances={instances}
        termId={termId}
        instructorOptions={instructorOptions}
        pendingInstructorOptions={pendingInstructorOptions}
      />
    ) : null
  }

  return (
    <Stack gap="md">
      <Card withBorder shadow="none" radius="md">
        <LevelSummary level={level} lessonCount={lessonCount} title />
      </Card>

      {curriculumLink && (
        <Guard for="program.manage">
          <LevelSettings level={level} termId={termId} />
          <LevelCurriculumPanel
            levelId={level.id}
            link={curriculumLink}
            options={curriculumOptions}
            currentStages={level.stages}
            termId={termId}
          />
        </Guard>
      )}

      {!linked ? (
        <Text size="sm" c="dimmed">
          Link a curriculum to schedule classes
        </Text>
      ) : (
        level.stages
          .filter((stage) => stageRows[stage.id] !== undefined)
          .map((stage) => (
            <Stack key={stage.id} gap="xs" component="section" aria-label={stage.name}>
              <StageHeading stage={stage} />
              {(stageRows[stage.id] ?? []).length === 0 ? (
                <Text size="sm" c="dimmed">
                  No classes in this stage yet.
                </Text>
              ) : (
                (stageRows[stage.id] ?? []).map((row) => (
                  <ClassCard
                    key={row.curriculumClassId}
                    row={row}
                    swimmingClass={instances.get(row.curriculumClassId)}
                    href={classHref(row)}
                  />
                ))
              )}
            </Stack>
          ))
      )}
    </Stack>
  )
}
