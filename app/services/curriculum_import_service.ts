import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import Level from '#models/level'
import type LevelStageSkill from '#models/level_stage_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import { byName } from '#services/natural_sort'
import SkillBankService from '#services/skill_bank_service'

/** How long a class made by an import lasts, until the author changes it. */
const IMPORTED_CLASS_MINUTES = 30

export type ImportableLevel = { id: number; label: string; stageCount: number }

function normalised(name: string) {
  return name.trim().toLowerCase()
}

export type CurriculumImport = {
  curriculum: Curriculum
  /** Level skill names left off their stages: hidden or archived in the Skill Bank. */
  skippedSkills: string[]
}

/**
 * Builds a draft curriculum from a Program Level: its stages, each stage's
 * skills (taken into the organisation's Skill Bank) and new, empty classes for
 * the author to combine skills into. Programs, Levels and their stages and skills
 * are only read.
 */
@inject()
export default class CurriculumImportService {
  constructor(protected skillBank: SkillBankService) {}

  /** Every Program's Levels, as "Program · Level", by program and then level code. */
  async levels(): Promise<ImportableLevel[]> {
    const levels = await Level.query()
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
      .preload('program')
      .preload('stages', (stages) =>
        stages
          .orderBy('position')
          .orderBy('id')
          .preload('skills', (skills) => skills.orderBy('id'))
      )
      .firstOrFail()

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
          name: await this.freeName(organisationId, `${level.program.name} · ${level.name}`, trx),
          status: 'draft',
        },
        { client: trx }
      )

      const skipped = new Map<string, string>()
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

        const count =
          levelStage.classesCount && levelStage.classesCount >= 1 ? levelStage.classesCount : 1
        for (let number = 1; number <= count; number++) {
          // Imports always make new classes; a taken name gets " (2)", " (3)"…
          const curriculumClass = await CurriculumClass.create(
            {
              organisationId,
              name: await this.freeClassName(
                organisationId,
                `${level.name.trim()} · ${name} · Class ${number}`,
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
  private resolve(organisationId: number, bank: SkillBankSkill[], skill: LevelStageSkill) {
    const own = bank.filter((entry) => entry.organisationId === organisationId)
    const bySource = own.find((entry) => entry.sourceKey === `level_stage_skill:${skill.id}`)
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
