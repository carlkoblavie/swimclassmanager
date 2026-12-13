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

/** A Level's curriculum classes keyed levelId → levelStageId. */
export type LevelClasses = Record<number, Record<number, LevelClassRow[]>>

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
