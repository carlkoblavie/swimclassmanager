import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * The one legacy class that has no curriculum class: deleted by the link step
 * when it has no lessons and no enrolments.
 */
export const ORPHAN_CLASS_NAME = 'Watersmart - Gaia Full — Saturday'

export type ClassLinkReport = {
  /** Classes given a curriculum class. */
  linked: number
  /** Names of the classes deleted. */
  deleted: string[]
  /** One line per class whose own aim, goals or skills differ from its curriculum class. */
  differences: string[]
}

type ClassRow = {
  id: number
  school_id: number
  level_id: number
  term_id: number | null
  name: string
  aim: string | null
  assessment_goals: string | null
  cancelled_at: string | null
  level_name: string
  curriculum_id: number | null
  level_stage_position: number | null
  level_stage_name: string | null
}

type PlacementRow = {
  curriculum_id: number
  curriculum_class_id: number
  name: string
  main_objective: string | null
  stage_position: number
  stage_name: string
}

/** Lowercase, collapse whitespace, trim. */
export function normaliseClassName(name: string) {
  return name.toLowerCase().replace(/\s+/g, ' ').trim()
}

function sameText(a: string | null, b: string | null) {
  return (a ?? '').replace(/\s+/g, ' ').trim() === (b ?? '').replace(/\s+/g, ' ').trim()
}

function parseGoals(value: string | null): string[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map((goal) => String(goal)) : []
  } catch {
    return [value]
  }
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((item, index) => sameText(item, b[index]))
}

function sameSet(a: number[], b: number[]) {
  const left = [...new Set(a)].sort((x, y) => x - y)
  const right = [...new Set(b)].sort((x, y) => x - y)
  return left.length === right.length && left.every((item, index) => item === right[index])
}

/**
 * Link every scheduled class (`swimming_classes`) to the curriculum class with
 * the same name (lowercased, whitespace collapsed) placed in its Level's
 * curriculum, any stage. Deletes the one known orphan when it is unused.
 *
 * Checks everything before writing: throws one Error naming every class that
 * matches nothing, every class whose Level stage is not at its curriculum
 * class's stage position, and every pair of non-cancelled classes that would share a
 * (school, term, Level, curriculum class) instance. Uses raw queries so it runs
 * from the migration that adds `curriculum_class_id`, whatever the models say.
 */
export async function linkClassesToCurriculum(
  trx: TransactionClientContract
): Promise<ClassLinkReport> {
  const classes: ClassRow[] = await trx
    .from('swimming_classes as sc')
    .join('levels as l', 'l.id', 'sc.level_id')
    .leftJoin('level_stages as ls', 'ls.id', 'sc.level_stage_id')
    .select(
      'sc.id',
      'sc.school_id',
      'sc.level_id',
      'sc.term_id',
      'sc.name',
      'sc.aim',
      'sc.assessment_goals',
      'sc.cancelled_at',
      'l.name as level_name',
      'l.curriculum_id',
      'ls.position as level_stage_position',
      'ls.name as level_stage_name'
    )
    .orderBy('sc.id')

  const placements: PlacementRow[] = await trx
    .from('curriculum_stage_classes as csc')
    .join('curriculum_classes as cc', 'cc.id', 'csc.curriculum_class_id')
    .join('curriculum_stages as cs', 'cs.id', 'csc.curriculum_stage_id')
    .select(
      'csc.curriculum_id',
      'csc.curriculum_class_id',
      'cc.name',
      'cc.main_objective',
      'cs.position as stage_position',
      'cs.name as stage_name'
    )

  const byCurriculum = new Map<number, Map<string, PlacementRow>>()
  for (const placement of placements) {
    const names = byCurriculum.get(placement.curriculum_id) ?? new Map<string, PlacementRow>()
    names.set(normaliseClassName(placement.name), placement)
    byCurriculum.set(placement.curriculum_id, names)
  }

  const problems: string[] = []
  const toDelete: ClassRow[] = []
  const matches: { row: ClassRow; target: PlacementRow }[] = []

  for (const row of classes) {
    if (normaliseClassName(row.name) === normaliseClassName(ORPHAN_CLASS_NAME)) {
      const lesson = await trx.from('class_lessons').where('swimming_class_id', row.id).first()
      const enrolment = await trx.from('enrollments').where('swimming_class_id', row.id).first()
      if (lesson || enrolment) {
        problems.push(
          `"${row.name}" (class ${row.id}, ${row.level_name}) has lessons or enrolments and no curriculum class`
        )
      } else {
        toDelete.push(row)
      }
      continue
    }

    const target =
      row.curriculum_id === null
        ? undefined
        : byCurriculum.get(row.curriculum_id)?.get(normaliseClassName(row.name))
    if (!target) {
      const why =
        row.curriculum_id === null
          ? 'its Level has no curriculum'
          : "no class with this name in its Level's curriculum"
      problems.push(`"${row.name}" (class ${row.id}, ${row.level_name}): ${why}`)
      continue
    }
    // Level stages mirror curriculum stages by position, so the class must sit on the Level
    // stage at its curriculum class's stage position.
    if (row.level_stage_position !== target.stage_position) {
      problems.push(
        `"${row.name}" (class ${row.id}, ${row.level_name}): its Level stage ${row.level_stage_position ?? '?'} (${row.level_stage_name ?? 'none'}) is not curriculum stage ${target.stage_position} (${target.stage_name})`
      )
      continue
    }
    matches.push({ row, target })
  }

  const instances = new Map<string, ClassRow>()
  for (const { row, target } of matches) {
    if (row.cancelled_at !== null) continue
    const key = [row.school_id, row.term_id ?? 'no term', row.level_id, target.curriculum_class_id]
      .map(String)
      .join(':')
    const other = instances.get(key)
    if (other) {
      problems.push(
        `"${other.name}" (class ${other.id}) and "${row.name}" (class ${row.id}) in ${row.level_name} both run curriculum class "${target.name}" in the same term`
      )
      continue
    }
    instances.set(key, row)
  }

  if (problems.length > 0) {
    throw new Error(
      `Cannot link classes to curriculum classes:\n${problems.map((p) => `- ${p}`).join('\n')}`
    )
  }

  for (const row of toDelete) {
    // Foreign keys may be off during the migration, so cascades do not fire.
    await trx.from('class_skills').where('swimming_class_id', row.id).delete()
    await trx.from('swimming_classes').where('id', row.id).delete()
  }

  for (const { row, target } of matches) {
    await trx
      .from('swimming_classes')
      .where('id', row.id)
      .update({ curriculum_class_id: target.curriculum_class_id })
  }

  const differences = await describeDifferences(trx, matches)

  return { linked: matches.length, deleted: toDelete.map((row) => row.name), differences }
}

async function describeDifferences(
  trx: TransactionClientContract,
  matches: { row: ClassRow; target: PlacementRow }[]
): Promise<string[]> {
  if (matches.length === 0) return []
  const classIds = matches.map(({ row }) => row.id)
  const curriculumClassIds = [...new Set(matches.map(({ target }) => target.curriculum_class_id))]

  const goals: { curriculum_class_id: number; text: string }[] = await trx
    .from('curriculum_class_goals')
    .whereIn('curriculum_class_id', curriculumClassIds)
    .orderBy('position')
    .select('curriculum_class_id', 'text')
  const curriculumSkills: { curriculum_class_id: number; skill_bank_skill_id: number }[] = await trx
    .from('curriculum_class_skills')
    .whereIn('curriculum_class_id', curriculumClassIds)
    .select('curriculum_class_id', 'skill_bank_skill_id')
  const classSkills: { swimming_class_id: number; skill_bank_skill_id: number }[] = await trx
    .from('class_skills')
    .whereIn('swimming_class_id', classIds)
    .select('swimming_class_id', 'skill_bank_skill_id')

  const lines: string[] = []
  for (const { row, target } of matches) {
    const fields: string[] = []
    if (!sameText(row.aim, target.main_objective)) fields.push('aim')
    const wantedGoals = goals
      .filter((goal) => goal.curriculum_class_id === target.curriculum_class_id)
      .map((goal) => goal.text)
    if (!sameList(parseGoals(row.assessment_goals), wantedGoals)) fields.push('goals')
    const own = classSkills
      .filter((skill) => skill.swimming_class_id === row.id)
      .map((skill) => skill.skill_bank_skill_id)
    const wantedSkills = curriculumSkills
      .filter((skill) => skill.curriculum_class_id === target.curriculum_class_id)
      .map((skill) => skill.skill_bank_skill_id)
    if (!sameSet(own, wantedSkills)) fields.push('skills')
    if (fields.length > 0) {
      lines.push(
        `"${row.name}" (class ${row.id}, ${row.level_name}) differs from curriculum class "${target.name}" in: ${fields.join(', ')}`
      )
    }
  }
  return lines
}
