import type { Data } from '@generated/data'
import type {
  InertiaProps,
  LevelClassRow,
  ProgramClassCard,
  ProgramTreeNode,
  ProgramTreeSelection,
} from '~/types'
import type { Breadcrumb } from '~/components/curriculum/shell_crumbs'
import type { CurriculumChoice } from '~/components/level_form'
import type { LevelCurriculumLink } from '~/components/programs/level_settings_drawer'
import type { ClassPage } from '~/components/classes/class_page_body'
import LevelPane from '~/components/programs/level_pane'
import ProgramPane from '~/components/programs/program_pane'
import { programsHref } from '~/components/programs/programs_href'
import ProgramsLanding from '~/components/programs/programs_landing'
import ProgramsShell from '~/components/programs/programs_shell'

type PageProps = InertiaProps<{
  tree: ProgramTreeNode[]
  termOptions: Data.SwimYear[]
  selectedTermId: number | null
  selected: ProgramTreeSelection
  // Which node the right pane shows.
  pane: 'landing' | 'program' | 'level' | 'stage' | 'class'
  // Landing: the program cards.
  programs: Data.Program.Variants['forCard'][]
  // Program: the program with its Levels.
  program: Data.Program | null
  // Level, stage or class: the Level and its stages' curriculum classes (narrowed to the
  // selection).
  level: Data.Level.Variants['forClassOption'] | null
  stageRows: Record<number, LevelClassRow[]>
  // Class: the class page of the selected term's live instance (swimmingClass null when
  // there is none).
  swimmingClass: ClassPage['swimmingClass'] | null
  activityBank: ClassPage['activityBank']
  lessonPhases: ClassPage['lessonPhases']
  lessonSkillBank: ClassPage['lessonSkillBank']
  canManageLessons: boolean
  roster: ClassPage['roster']
  // Level and stage panes: light class cards per Level stage.
  classCards: Record<number, ProgramClassCard[]>
  // The selected term's lessons per Level, keyed by levelId.
  levelLessonCounts: Record<number, number>
  // Stages this user may schedule for; null = no per-stage restriction (managers).
  leadStageIds: number[] | null
  // Program managers only.
  curriculumLink: LevelCurriculumLink | null
  curriculumOptions: CurriculumChoice[]
  instructorOptions: Data.Membership[]
  pendingInstructorOptions: Data.Invitation[]
}>

export default function ProgramsIndex({
  tree,
  termOptions,
  selectedTermId,
  selected,
  pane,
  programs,
  program,
  level,
  stageRows,
  swimmingClass,
  activityBank,
  lessonPhases,
  lessonSkillBank,
  canManageLessons,
  roster,
  classCards,
  levelLessonCounts,
  leadStageIds,
  curriculumLink,
  curriculumOptions,
  instructorOptions,
  pendingInstructorOptions,
}: PageProps) {
  const term =
    termOptions
      .flatMap((swimYear) => swimYear.terms)
      .find((entry) => entry.id === selectedTermId) ?? null
  const home = { label: 'Programs', href: programsHref({}, selectedTermId) }

  let breadcrumbs: Breadcrumb[] = []
  let body = <ProgramsLanding programs={programs} termId={selectedTermId} />

  if (pane === 'program' && program) {
    breadcrumbs = [home, { label: program.name }]
    body = (
      <ProgramPane
        program={program}
        levelLessonCounts={levelLessonCounts}
        termId={selectedTermId}
      />
    )
  } else if (level) {
    const levelCrumb = {
      label: level.name,
      href: programsHref({ levelId: level.id }, selectedTermId),
    }
    const stage = level.stages.find((entry) => entry.id === selected.stageId)
    const row = Object.values(stageRows)
      .flat()
      .find((entry) => entry.curriculumClassId === selected.curriculumClassId)
    breadcrumbs = [
      home,
      {
        label: level.programName,
        href: programsHref({ programId: level.programId }, selectedTermId),
      },
      ...(pane === 'level' ? [{ label: level.name }] : [levelCrumb]),
      ...(pane === 'stage' && stage ? [{ label: stage.name }] : []),
      ...(pane === 'class' && row ? [{ label: row.name }] : []),
    ]
    body = (
      <LevelPane
        level={level}
        classPage={
          swimmingClass
            ? {
                swimmingClass,
                activityBank,
                lessonPhases,
                lessonSkillBank,
                canManageLessons,
                roster,
              }
            : null
        }
        stageRows={stageRows}
        classCards={classCards}
        lessonCount={levelLessonCounts[level.id] ?? 0}
        schedule={{ term, leadStageIds }}
        termId={selectedTermId}
        curriculumLink={curriculumLink}
        curriculumOptions={curriculumOptions}
        instructorOptions={instructorOptions}
        pendingInstructorOptions={pendingInstructorOptions}
        pane={pane === 'stage' || pane === 'class' ? pane : 'level'}
        stageId={selected.stageId}
      />
    )
  }

  return (
    <ProgramsShell
      tree={tree}
      termOptions={termOptions}
      selectedTermId={selectedTermId}
      selected={selected}
      breadcrumbs={breadcrumbs}
    >
      {body}
    </ProgramsShell>
  )
}
