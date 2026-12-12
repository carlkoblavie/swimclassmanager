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
