import { useState, type ReactNode } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { Anchor, Badge, Button, Card, Divider, Group, Stack, Text, Title } from '@mantine/core'
import { IconSettings } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import type { LevelClassRow, ProgramClassCard } from '~/types'
import { Guard } from '~/utils/permissions'
import { curriculumLinkLabel } from '~/components/curriculum_stage_checklist'
import LevelSettingsDrawer, {
  LevelInstructors,
  type LevelCurriculumLink,
  type LevelCurriculumOption,
} from '~/components/programs/level_settings_drawer'
import StageClassRow from '~/components/stage_class_row'
import ClassPageBody, { type ClassPage } from '~/components/classes/class_page_body'
import { programsHref } from '~/components/programs/programs_href'
import StageBlock, {
  ClassCard,
  StageHeading,
  type ScheduleContext,
} from '~/components/programs/stage_block'

/**
 * A Level's header as the Programs page showed it: name, age group, audience, availability,
 * the selected term's lesson count, and its curriculum.
 */
export function LevelSummary({
  level,
  lessonCount,
  href,
  title = false,
  action,
}: {
  level: Data.Level
  // The selected term's lessons: the Level's lesson cap is per term.
  lessonCount: number
  // Opens the Level; omitted when it is the page itself.
  href?: string
  // The page's own heading rather than a row in a list.
  title?: boolean
  // Shown at the end of the first row (the Level's Settings button).
  action?: ReactNode
}) {
  return (
    <div>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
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
        {action}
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
        {typeof level.classesCount === 'number' && (
          <Text span size="sm" fw={600} c="dimmed">
            {lessonCount} of {level.classesCount} lessons generated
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

/**
 * The right pane for a selected Level, stage or class. The Level: its header, (program
 * managers) its settings and curriculum link, then its classes as cards under plain stage
 * headings. A stage: its instructors and its class cards. A class: the class page of the
 * term's live instance, else its curriculum details (open) and Schedule lessons.
 */
export default function LevelPane({
  pane,
  level,
  classPage,
  stageRows,
  classCards,
  lessonCount,
  schedule,
  termId,
  curriculumLink,
  curriculumOptions,
  instructorOptions,
  pendingInstructorOptions,
  stageId,
}: {
  pane: 'level' | 'stage' | 'class'
  level: Data.Level
  // The class pane's live instance this term, as its class page.
  classPage: ClassPage | null
  // Curriculum classes per Level stage, narrowed by the server to the selection.
  stageRows: Record<number, LevelClassRow[]>
  // The Level and stage panes' class cards, keyed by Level stage.
  classCards: Record<number, ProgramClassCard[]>
  lessonCount: number
  schedule: ScheduleContext
  termId: number | null
  // Sent to program managers only.
  curriculumLink: LevelCurriculumLink | null
  curriculumOptions: LevelCurriculumOption[]
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
  stageId?: number
}) {
  const linked = level.curriculum !== null && level.curriculum !== undefined
  const [settingsOpen, setSettingsOpen] = useState(false)
  const classHref = (card: ProgramClassCard) =>
    programsHref({ levelId: level.id, classId: card.curriculumClassId }, termId)

  if (pane === 'class') {
    if (classPage) {
      const curriculumClassId = classPage.swimmingClass.curriculumClassId
      return (
        // Keyed by class and term: another term's lessons start with fresh page state.
        <ClassPageBody
          key={`${classPage.swimmingClass.id}:${termId}`}
          {...classPage}
          schedule={{ term: schedule.term }}
          lessonHref={(query) =>
            programsHref({ levelId: level.id, classId: curriculumClassId, ...query }, termId)
          }
        />
      )
    }
    // Not running this term: the curriculum class's details, open, and Schedule lessons.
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
        swimmingClass={undefined}
        detailsOpen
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
        cards={classCards[stage.id] ?? []}
        termId={termId}
      />
    ) : null
  }

  return (
    <Stack gap="md">
      <Card withBorder shadow="none" radius="md">
        <LevelSummary
          level={level}
          lessonCount={lessonCount}
          title
          action={
            curriculumLink && (
              <Guard for="program.manage">
                <Button
                  type="button"
                  variant="default"
                  size="xs"
                  leftSection={<IconSettings size={15} />}
                  onClick={() => setSettingsOpen(true)}
                  style={{ flexShrink: 0 }}
                >
                  Settings
                </Button>
              </Guard>
            )
          }
        />
        {curriculumLink && (
          <Guard for="program.manage">
            <Divider my="md" />
            <LevelInstructors
              level={level}
              termId={termId}
              instructorOptions={instructorOptions}
              pendingInstructorOptions={pendingInstructorOptions}
            />
          </Guard>
        )}
      </Card>
      {curriculumLink && (
        <Guard for="program.manage">
          <LevelSettingsDrawer
            opened={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            level={level}
            link={curriculumLink}
            options={curriculumOptions}
            termId={termId}
          />
        </Guard>
      )}

      <Text size="xs" tt="uppercase" c="dimmed" fw={700} lts="0.05em">
        Levels
      </Text>
      {!linked ? (
        <Text size="sm" c="dimmed">
          Link a curriculum to schedule classes
        </Text>
      ) : (
        level.stages
          .filter((stage) => classCards[stage.id] !== undefined)
          .map((stage) => (
            <Stack key={stage.id} gap="xs" component="section" aria-label={stage.name}>
              <StageHeading stage={stage} />
              {(classCards[stage.id] ?? []).length === 0 ? (
                <Text size="sm" c="dimmed">
                  No classes in this stage yet.
                </Text>
              ) : (
                (classCards[stage.id] ?? []).map((card) => (
                  <ClassCard key={card.curriculumClassId} card={card} href={classHref(card)} />
                ))
              )}
            </Stack>
          ))
      )}
    </Stack>
  )
}
