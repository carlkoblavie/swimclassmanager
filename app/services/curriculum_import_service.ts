import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type ClassSkill from '#models/class_skill'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import Level from '#models/level'
import type LevelStageSkill from '#models/level_stage_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import SwimmingClass from '#models/swimming_class'
import { byName } from '#services/natural_sort'
import SkillBankService from '#services/skill_bank_service'

/** How long a class made by an import lasts, until the author changes it. */
const IMPORTED_CLASS_MINUTES = 30

export type ImportableLevel = { id: number; label: string; stageCount: number }

function normalised(name: string) {
  return name.trim().toLowerCase()
}

/** A Level name's trailing Full, Half or Quarter: the part of a curriculum a program sells. */
const SOLD_AS = /\s+(full|half|quarter)$/i

/**
 * The curriculum a Level teaches, without the school and the Full, Half or
 * Quarter it is sold as: "Watersmart - Gaia Full" is "Watersmart". A name
 * without one of those words is kept whole.
 */
export function curriculumNameFor(levelName: string) {
  const name = levelName.trim()
  const unsold = name.replace(SOLD_AS, '').trim()
  if (unsold === name || unsold === '') {
    return name
  }
  const dash = unsold.lastIndexOf(' - ')
  return (dash > 0 ? unsold.slice(0, dash) : unsold).trim()
}

/** A Level class's assessment goals (stored as a JSON list), without blanks. */
function goalsOf(assessmentGoals: string | null): string[] {
  if (!assessmentGoals?.trim()) {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(assessmentGoals)
  } catch {
    return [assessmentGoals.trim()]
  }
  const list = Array.isArray(parsed) ? parsed : [parsed]
  return list.flatMap((goal) => (typeof goal === 'string' && goal.trim() ? [goal.trim()] : []))
}

/** A Level class that teaches something: it has an aim or assessment goals. */
function teaches(swimmingClass: SwimmingClass) {
  return Boolean(swimmingClass.aim?.trim()) || goalsOf(swimmingClass.assessmentGoals).length > 0
}

export type CurriculumImport = {
  curriculum: Curriculum
  /** Level skill names left off their stages: hidden or archived in the Skill Bank. */
  skippedSkills: string[]
}

/**
 * Builds a draft curriculum from a Program Level: its stages, each stage's
 * skills (taken into the organisation's Skill Bank) and its classes. A Level
 * stage's classes come in as library classes with their objective, goals,
 * skills and prerequisites; a stage without classes gets new, empty ones for
 * the author to combine skills into. Programs, Levels, their stages, skills
 * and classes are only read.
 */
@inject()
export default class CurriculumImportService {
  constructor(protected skillBank: SkillBankService) {}

  /** The organisation's Program Levels, as "Program · Level", by program and then level code. */
  async levels(organisationId: number): Promise<ImportableLevel[]> {
    const levels = await Level.query()
      .withScopes((scopes) => scopes.forOrganisation(organisationId))
      .preload('program')
      .withCount('stages')
      .join('programs', 'programs.id', 'levels.program_id')
      .select('levels.*')
      .orderBy('levels.code')
      .orderBy('levels.id')
    // Stable, so each program's levels stay in code order.
    levels.sort((a, b) => byName(a.program.name, b.program.name) || a.program.id - b.program.id)

    return levels.map((level) => ({
      id: level.id,
      label: `${level.program.name} · ${level.name}`,
      stageCount: Number(level.$extras.stages_count ?? 0),
    }))
  }

  /**
   * Imports a Level as a new draft curriculum. A Level skill whose bank skill
   * is hidden or archived in the organisation's Skill Bank is not added to
   * its stage; its name is returned in `skippedSkills`.
   */
  async importLevel(organisationId: number, levelId: number): Promise<CurriculumImport> {
    const level = await Level.query()
      .where('id', levelId)
      .withScopes((scopes) => scopes.forOrganisation(organisationId))
      .preload('program')
      .preload('stages', (stages) =>
        stages
          .orderBy('position')
          .orderBy('id')
          .preload('skills', (skills) => skills.orderBy('id'))
      )
      .firstOrFail()
    // Classes without an aim or goals (a schedule, not content) are left out.
    const allLevelClasses = await SwimmingClass.query()
      .where('levelId', level.id)
      .preload('classSkills', (skills) => skills.orderBy('id').preload('skillBankSkill'))
      .orderBy('id')
    const levelClasses = allLevelClasses.filter(teaches)
    const baseName = curriculumNameFor(level.name)

    // Global default skills first, so a Level skill with a default's name resolves to it.
    await this.skillBank.ensureDefaults()

    return db.transaction(async (trx) => {
      await this.skillBank.syncLegacyStageSkillModels(
        organisationId,
        level.stages.flatMap((stage) => stage.skills),
        trx
      )
      const bank = await SkillBankSkill.query({ client: trx }).where((query) => {
        query
          .where('organisationId', organisationId)
          .orWhere((global) => global.whereNull('organisationId').where('isActive', true))
      })

      const curriculum = await Curriculum.create(
        {
          organisationId,
          name: await this.freeName(organisationId, baseName, trx),
          status: 'draft',
        },
        { client: trx }
      )

      const skipped = new Map<string, string>()
      const levelSkills = level.stages.flatMap((stage) => stage.skills)
      // The library classes each Level stage became, in placement order.
      const classesOfStage = new Map<number, number[]>()
      // Each Level class is taken once, however many times it is run.
      const taken = new Set<string>()
      for (const [index, levelStage] of level.stages.entries()) {
        const name = levelStage.name.trim()
        const stage = await CurriculumStage.create(
          { curriculumId: curriculum.id, name, position: index + 1 },
          { client: trx }
        )

        const skillIds: number[] = []
        for (const skill of levelStage.skills) {
          const resolved = this.resolve(organisationId, bank, skill)
          if (!resolved) {
            const skippedName = skill.name.trim()
            skipped.set(normalised(skippedName), skippedName)
          } else if (!skillIds.includes(resolved.id)) {
            skillIds.push(resolved.id)
          }
        }
        for (const [skillIndex, skillBankSkillId] of skillIds.entries()) {
          await CurriculumStageSkill.create(
            { curriculumStageId: stage.id, skillBankSkillId, position: skillIndex + 1 },
            { client: trx }
          )
        }

        const placed: number[] = []
        classesOfStage.set(levelStage.id, placed)
        const stageClasses = levelClasses.filter((entry) => {
          const key = normalised(entry.name)
          if (entry.levelStageId !== levelStage.id || taken.has(key)) {
            return false
          }
          taken.add(key)
          return true
        })
        for (const levelClass of stageClasses) {
          const curriculumClass = await CurriculumClass.create(
            {
              organisationId,
              name: await this.freeClassName(organisationId, levelClass.name.trim(), trx),
              durationMinutes: levelClass.durationMinutes,
              // Keeps the class's own lesson cap; an uncapped class still needs one set.
              lessonsCount: levelClass.maxLessons < 9999 ? levelClass.maxLessons : null,
              mainObjective: levelClass.aim?.trim() || null,
            },
            { client: trx }
          )
          for (const [goalIndex, text] of goalsOf(levelClass.assessmentGoals).entries()) {
            await CurriculumClassGoal.create(
              { curriculumClassId: curriculumClass.id, text, position: goalIndex + 1 },
              { client: trx }
            )
          }
          const classSkillIds: number[] = []
          for (const classSkill of levelClass.classSkills) {
            const resolved = this.resolveClassSkill(organisationId, bank, classSkill, levelSkills)
            if (!resolved) {
              const skippedName = classSkill.skillBankSkill?.name.trim()
              if (skippedName) skipped.set(normalised(skippedName), skippedName)
            } else if (!classSkillIds.includes(resolved.id)) {
              classSkillIds.push(resolved.id)
            }
          }
          for (const skillBankSkillId of classSkillIds) {
            await CurriculumClassSkill.create(
              { curriculumClassId: curriculumClass.id, skillBankSkillId },
              { client: trx }
            )
          }
          // A prerequisite stage means its classes: those placed before this one,
          // never a later stage, so prerequisites cannot loop.
          const prerequisiteIds = levelClass.prerequisiteStageId
            ? [...(classesOfStage.get(levelClass.prerequisiteStageId) ?? [])]
            : []
          for (const prerequisiteClassId of prerequisiteIds) {
            await CurriculumClassPrerequisite.create(
              { curriculumClassId: curriculumClass.id, prerequisiteClassId },
              { client: trx }
            )
          }
          placed.push(curriculumClass.id)
          await CurriculumStageClass.create(
            {
              curriculumId: curriculum.id,
              curriculumStageId: stage.id,
              curriculumClassId: curriculumClass.id,
              position: placed.length,
            },
            { client: trx }
          )
        }
        if (placed.length > 0) {
          continue
        }

        const count =
          levelStage.classesCount && levelStage.classesCount >= 1 ? levelStage.classesCount : 1
        for (let number = 1; number <= count; number++) {
          // Imports always make new classes; a taken name gets " (2)", " (3)"…
          const curriculumClass = await CurriculumClass.create(
            {
              organisationId,
              name: await this.freeClassName(
                organisationId,
                `${baseName} · ${name} · Class ${number}`,
                trx
              ),
              durationMinutes: IMPORTED_CLASS_MINUTES,
            },
            { client: trx }
          )
          await CurriculumStageClass.create(
            {
              curriculumId: curriculum.id,
              curriculumStageId: stage.id,
              curriculumClassId: curriculumClass.id,
              position: number,
            },
            { client: trx }
          )
        }
      }

      return { curriculum, skippedSkills: [...skipped.values()] }
    })
  }

  /**
   * The active bank skill a Level class's skill is for this organisation: the
   * skill itself when the organisation sees it, else what its Level skill or its
   * name resolves to. Null when that skill is hidden or archived.
   */
  private resolveClassSkill(
    organisationId: number,
    bank: SkillBankSkill[],
    classSkill: ClassSkill,
    levelSkills: LevelStageSkill[]
  ) {
    const levelSkill = levelSkills.find((entry) => entry.id === classSkill.levelStageSkillId)
    if (levelSkill) {
      return this.resolve(organisationId, bank, levelSkill)
    }
    const own = bank.find(
      (entry) => entry.id === classSkill.skillBankSkillId && entry.organisationId === organisationId
    )
    if (own) {
      return own.isActive ? own : null
    }
    const name = classSkill.skillBankSkill?.name
    return name ? this.resolve(organisationId, bank, { id: null, name }) : null
  }

  /** `base`, or `base (2)`, `base (3)`… when the organisation's library has that class name. */
  private async freeClassName(
    organisationId: number,
    base: string,
    trx: TransactionClientContract
  ) {
    let candidate = base
    for (
      let number = 2;
      await CurriculumClass.nameTaken(organisationId, candidate, { trx });
      number++
    ) {
      candidate = `${base} (${number})`
    }
    return candidate
  }

  /** `base`, or `base (2)`, `base (3)`… when the organisation already has that name. */
  private async freeName(organisationId: number, base: string, trx: TransactionClientContract) {
    const existing = await Curriculum.query({ client: trx })
      .where('organisationId', organisationId)
      .select('name')
    const taken = new Set(existing.map((row) => normalised(row.name)))
    let candidate = base
    for (let number = 2; taken.has(normalised(candidate)); number++) {
      candidate = `${base} (${number})`
    }
    return candidate
  }

  /**
   * The active organisation bank skill a Level skill became: the one synced
   * from it (by source key), else the organisation's own skill with its name,
   * else a global skill with its name. Null when that skill is hidden or
   * archived, so it is never a stage skill nobody can cover.
   */
  private resolve(
    organisationId: number,
    bank: SkillBankSkill[],
    skill: { id: number | null; name: string }
  ) {
    const own = bank.filter((entry) => entry.organisationId === organisationId)
    const bySource =
      skill.id === null
        ? undefined
        : own.find((entry) => entry.sourceKey === `level_stage_skill:${skill.id}`)
    if (bySource?.isActive) {
      return bySource
    }
    const name = normalised(skill.name)
    // A global skill the organisation overrides (its own copy, or hidden) is not offered to it.
    const overridden = new Set(
      own.flatMap((entry) =>
        entry.sourceType === 'global' && entry.sourceKey
          ? [Number(entry.sourceKey.split(':')[1])]
          : []
      )
    )
    return (
      own.find((entry) => entry.isActive && normalised(entry.name) === name) ??
      bank.find(
        (entry) =>
          entry.organisationId === null &&
          !overridden.has(entry.id) &&
          normalised(entry.name) === name
      ) ??
      null
    )
  }
}
