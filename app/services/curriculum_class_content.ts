import type CurriculumClass from '#models/curriculum_class'
import type CurriculumClassGoal from '#models/curriculum_class_goal'
import type SkillBankSkill from '#models/skill_bank_skill'
import { byName } from '#services/natural_sort'

/** A curriculum class's content as class displays show it (scheduled instance or not). */
export type CurriculumClassContent = {
  name: string
  aim: string | null
  durationMinutes: number
  assessmentGoals: string[]
  skills: ContentSkill[]
  prerequisites: { id: number; name: string }[]
}

export type ContentSkill = {
  id: number
  name: string
  passCriteria: string | null
  activities: { id: number; name: string }[]
}

/** A bank skill as class and lesson displays show it. */
export function skillContent(skill: SkillBankSkill): ContentSkill {
  return {
    id: skill.id,
    name: skill.name,
    passCriteria: skill.passCriteria,
    // Bank skills carry no activities of their own (activities live in the Activity Bank).
    activities: [],
  }
}

/**
 * The single shaping of a curriculum class's live content: name, main objective (as the
 * class aim), goals (as assessment goals), skills and prerequisites, skills and
 * prerequisites in name order as the curriculum editor lists them. Relations that were not
 * preloaded (see `CurriculumClass.withContent`) read as empty.
 */
export function curriculumClassContent(curriculumClass: CurriculumClass): CurriculumClassContent {
  const preloaded = curriculumClass.$preloaded as {
    goals?: CurriculumClassGoal[]
    skills?: SkillBankSkill[]
    prerequisites?: CurriculumClass[]
  }

  return {
    name: curriculumClass.name,
    aim: curriculumClass.mainObjective,
    durationMinutes: curriculumClass.durationMinutes,
    assessmentGoals: (preloaded.goals ?? [])
      .toSorted((a, b) => a.position - b.position)
      .map((goal) => goal.text)
      .filter((text) => text.trim() !== ''),
    skills: (preloaded.skills ?? []).toSorted((a, b) => byName(a.name, b.name)).map(skillContent),
    prerequisites: (preloaded.prerequisites ?? [])
      .toSorted((a, b) => byName(a.name, b.name))
      .map((prerequisite) => ({ id: prerequisite.id, name: prerequisite.name })),
  }
}
