import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Program from '#models/program'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import LevelStageActivity from '#models/level_stage_activity'
import LevelStageSkill from '#models/level_stage_skill'
import ClassSkill from '#models/class_skill'
import LessonActivity from '#models/lesson_activity'
import SwimmingClass from '#models/swimming_class'
import ProgramAuthoringException from '#exceptions/program_authoring_exception'
import SkillBankService from '#services/skill_bank_service'
import LevelCurriculumService from '#services/level_curriculum_service'
import { levelCode, nextTierNumber, programCode, stageCode } from '#values/account_code'
import type { Infer } from '@vinejs/vine/types'
import type { storeProgramValidator, updateProgramValidator } from '#validators/program'

type StoreData = Infer<typeof storeProgramValidator>
type UpdateData = Infer<typeof updateProgramValidator>

// Codes are strictly system-generated with platform-continuous numbers per
// tier; this state carries every existing code plus ones reserved in-batch.
export type CodeState = { levelCodes: string[]; stageCodes: string[] }

export async function loadCodeState(trx: TransactionClientContract): Promise<CodeState> {
  const [levels, stages] = await Promise.all([
    trx.from('levels').select('code'),
    trx.from('level_stages').select('code'),
  ])
  return {
    levelCodes: levels.map((row: { code: unknown }) => String(row.code)),
    stageCodes: stages.map((row: { code: unknown }) => String(row.code)),
  }
}

function reserveLevelCode(parentProgramCode: string, codes: CodeState): string {
  const code = levelCode(parentProgramCode, nextTierNumber(codes.levelCodes, 'level'))
  codes.levelCodes.push(code)
  return code
}

export function reserveStageCode(parentLevelCode: string, codes: CodeState): string {
  const code = stageCode(parentLevelCode, nextTierNumber(codes.stageCodes, 'stage'))
  codes.stageCodes.push(code)
  return code
}

export async function assertSkillsUnused(
  skillIds: number[],
  trx: TransactionClientContract
): Promise<void> {
  if (skillIds.length === 0) {
    return
  }
  const usedSkill = await ClassSkill.query({ client: trx })
    .whereIn('levelStageSkillId', skillIds)
    .first()
  if (usedSkill) {
    throw new ProgramAuthoringException('A skill in use by classes cannot be removed.')
  }
  const usedActivity = await LessonActivity.query({ client: trx })
    .whereHas('levelStageActivity', (query) => query.whereIn('levelStageSkillId', skillIds))
    .first()
  if (usedActivity) {
    throw new ProgramAuthoringException('An activity in use by classes cannot be removed.')
  }
}

export async function deleteSkills(
  skillIds: number[],
  trx: TransactionClientContract,
  organisationId?: number
): Promise<void> {
  if (skillIds.length === 0) {
    return
  }

  if (organisationId) {
    const skills = await LevelStageSkill.query({ client: trx }).whereIn('id', skillIds)
    await new SkillBankService().syncLegacyStageSkillModels(organisationId, skills, trx)
  }

  await LevelStageActivity.query({ client: trx }).whereIn('levelStageSkillId', skillIds).delete()
  await LevelStageSkill.query({ client: trx }).whereIn('id', skillIds).delete()
}

/**
 * Clear the way to delete these levels: their plans go too (school plan
 * settings cascade), unless one of them has been sold — then the level must
 * stay, and the caller's transaction rolls back.
 */
async function removeLevelPlans(
  levels: { id: number; name: string }[],
  trx: TransactionClientContract
): Promise<void> {
  if (levels.length === 0) {
    return
  }
  const plans = await trx
    .from('plans')
    .whereIn(
      'level_id',
      levels.map((level) => level.id)
    )
    .select('id', 'level_id')
  if (plans.length === 0) {
    return
  }
  const planIds = plans.map((plan: { id: number }) => plan.id)
  const [enrollmentPlan, purchaseItem] = await Promise.all([
    trx.from('enrollment_plans').whereIn('plan_id', planIds).select('plan_id').first(),
    trx.from('purchase_items').whereIn('plan_id', planIds).select('plan_id').first(),
  ])
  const soldPlanId = (enrollmentPlan ?? purchaseItem)?.plan_id as number | undefined
  if (soldPlanId !== undefined) {
    const soldLevelId = plans.find((plan: { id: number }) => plan.id === soldPlanId)?.level_id
    const level = levels.find((candidate) => candidate.id === soldLevelId) ?? levels[0]
    throw new ProgramAuthoringException(
      `${level.name} has plans that have been sold, so it can't be removed. Remove or hide it from sale in Plans instead.`
    )
  }
  await trx.from('plans').whereIn('id', planIds).delete()
}

export default class ProgramAuthoringService {
  private levelCurricula = new LevelCurriculumService()

  /**
   * Apply the submitted curriculum link inside the program transaction. An
   * omitted `curriculumId` leaves the level's link and stages untouched.
   */
  private async linkCurriculum(
    level: Level,
    input: { curriculumId?: number | null; stageCount?: number | null },
    trx: TransactionClientContract
  ): Promise<void> {
    if (input.curriculumId === undefined) {
      return
    }
    await this.levelCurricula.link(
      level,
      input.curriculumId,
      input.curriculumId === null ? null : (input.stageCount ?? null),
      trx
    )
  }

  /**
   * Create a program and its levels in one transaction. Levels carry no
   * price — what the website sells (and for how much) lives on Plans.
   */
  async create(data: StoreData, accountName: string, organisationId: number): Promise<Program> {
    return db.transaction(async (trx) => {
      const programCodes = (await trx.from('programs').select('code')).map(
        (row: { code: unknown }) => String(row.code)
      )
      const program = await Program.create(
        {
          name: data.name,
          description: data.description,
          organisationId,
          code: programCode(accountName, nextTierNumber(programCodes, 'program')),
        },
        { client: trx }
      )
      const codes = await loadCodeState(trx)
      for (const input of data.levels) {
        const level = await program.related('levels').create({
          name: input.name,
          ageGroup: input.ageGroup,
          description: input.description,
          // Fees live on Plans; the legacy column stays for old rows.
          defaultFee: 0,
          classesCount: input.classesCount,
          audience: input.audience,
          code: reserveLevelCode(program.code, codes),
        })
        await this.linkCurriculum(level, input, trx)
      }
      return program
    })
  }

  /**
   * Permanently delete a program with everything beneath it: levels, stages,
   * skills, activities, school settings, and every class and lesson scheduled
   * against them. Callers must confirm this destructive action first.
   */
  async destroy(program: Program): Promise<void> {
    await db.transaction(async (trx) => {
      const levels = await Level.query({ client: trx }).where('programId', program.id)
      const levelIds = levels.map((level) => level.id)

      if (levelIds.length > 0) {
        // Unsold plans go with their levels; a sold one refuses the delete.
        await removeLevelPlans(levels, trx)

        // Classes cascade their lessons, lesson activities, and class skills.
        await SwimmingClass.query({ client: trx }).whereIn('levelId', levelIds).delete()

        const stages = await LevelStage.query({ client: trx }).whereIn('levelId', levelIds)
        const stageIds = stages.map((stage) => stage.id)
        if (stageIds.length > 0) {
          const skills = await LevelStageSkill.query({ client: trx }).whereIn(
            'levelStageId',
            stageIds
          )
          await deleteSkills(
            skills.map((skill) => skill.id),
            trx
          )
          await LevelStage.query({ client: trx }).whereIn('id', stageIds).delete()
        }

        // School level settings (availability) cascade with their levels.
        await Level.query({ client: trx }).whereIn('id', levelIds).delete()
      }

      program.useTransaction(trx)
      await program.delete()
    })
  }

  /**
   * Update a program and reconcile its levels: levels with an id belonging to
   * this program are updated, levels without one are created, and existing
   * levels absent from the payload are removed. Stages are never written
   * here; a level's stages follow its curriculum link.
   */
  async update(program: Program, data: UpdateData): Promise<Program> {
    return db.transaction(async (trx) => {
      program.useTransaction(trx)
      program.merge({ name: data.name, description: data.description })
      await program.save()

      const existing = await Level.query({ client: trx }).where('programId', program.id)
      const existingById = new Map(existing.map((level) => [level.id, level]))
      const keptIds = new Set<number>()
      const codes = await loadCodeState(trx)

      for (const input of data.levels) {
        const attrs = {
          name: input.name,
          ageGroup: input.ageGroup,
          description: input.description,
          classesCount: input.classesCount,
          audience: input.audience,
        }
        const target = input.id ? existingById.get(input.id) : undefined
        let level: Level
        if (target) {
          target.useTransaction(trx)
          target.merge(attrs)
          await target.save()
          keptIds.add(target.id)
          level = target
        } else {
          const created = new Level()
          created.programId = program.id
          // Fees live on Plans; the legacy column stays for old rows.
          created.merge({ ...attrs, defaultFee: 0, code: reserveLevelCode(program.code, codes) })
          created.useTransaction(trx)
          await created.save()
          level = created
        }

        await this.linkCurriculum(level, input, trx)
      }

      for (const level of existing) {
        if (!keptIds.has(level.id)) {
          const usedLevel = await SwimmingClass.query({ client: trx })
            .where('levelId', level.id)
            .first()
          if (usedLevel) {
            throw new ProgramAuthoringException('A level with classes cannot be removed.')
          }
          await removeLevelPlans([level], trx)
          level.useTransaction(trx)
          await level.delete()
        }
      }

      return program
    })
  }
}
