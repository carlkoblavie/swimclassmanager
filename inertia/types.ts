import { type Data } from '@generated/data'
import { type PropsWithChildren } from 'react'
import { type JSONDataTypes } from '@adonisjs/core/types/transformers'

export type InertiaProps<T extends JSONDataTypes = {}> = PropsWithChildren<Data.SharedProps & T>

/** One curriculum class as a Level stage row lists it on the Programs page. */
export type LevelClassRow = {
  curriculumClassId: number
  name: string
  durationMinutes: number
  position: number
  aim: string | null
  assessmentGoals: string[]
  skills: {
    id: number
    name: string
    passCriteria: string | null
    activities: { id: number; name: string }[]
  }[]
  prerequisites: { id: number; name: string }[]
}

/** One program in the Programs tree: Program → Level → Level stage → curriculum class. */
export type ProgramTreeNode = {
  id: number
  name: string
  active: boolean
  levels: {
    id: number
    name: string
    stages: {
      /** The Level stage id. */
      id: number
      position: number
      name: string
      classes: { curriculumClassId: number; name: string; hasLessons: boolean }[]
    }[]
  }[]
}

/** The node a Programs page shows; the tree expands the path to it. */
export type ProgramTreeSelection = {
  programId?: number
  levelId?: number
  stageId?: number
  curriculumClassId?: number
}

/** A curriculum class card on the Programs Level and stage panes. */
export type ProgramClassCard = {
  curriculumClassId: number
  name: string
  aim: string | null
  // Lessons this member can see in the selected term.
  lessonCount: number
}

/** A plan warning on the class roster (see ClassRosterService.planWarnings). */
export type PlanWarning = 'low' | 'used_up' | 'no_plan' | 'no_next_plan'

/** A plan's usage in one cycle: every scheduled lesson counts, attended or missed. */
export type PlanUsageSummary = {
  name: string
  allowed: number
  used: number
  attended: number
  missed: number
  left: number
}

/** A class's children in one cycle with their plan usage (ClassRosterService). */
export type ClassRoster = {
  termId: number
  termName: string
  slots: { weekday: number; label: string; startTime: string | null; upcoming: number }[]
  children: {
    enrollmentId: number
    name: string
    plan: PlanUsageSummary | null
    lessonIds: number[]
    warnings: PlanWarning[]
  }[]
  others: { enrollmentId: number; name: string; planName: string | null }[]
}
