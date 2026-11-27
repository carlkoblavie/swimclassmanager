import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import PositionService from '#services/position_service'

type LinkTable = {
  table: 'curriculum_class_skills' | 'curriculum_stage_skills'
  parentColumn: 'curriculum_class_id' | 'curriculum_stage_id'
}

const CLASS_SKILLS: LinkTable = {
  table: 'curriculum_class_skills',
  parentColumn: 'curriculum_class_id',
}
const STAGE_SKILLS: LinkTable = {
  table: 'curriculum_stage_skills',
  parentColumn: 'curriculum_stage_id',
}

/**
 * Keeps an organisation's curriculum class skills and stage skills in step
 * with its Skill Bank: when a skill is replaced by another (a global skill
 * edited into an organisation override) or removed from the bank.
 */
@inject()
export default class CurriculumSkillLinksService {
  constructor(protected positions: PositionService) {}

  /**
   * Points the organisation's class and stage skill links at `toSkillId`
   * instead of `fromSkillId`. A class or stage that already has `toSkillId`
   * keeps that link and loses the `fromSkillId` one, so no pair is duplicated.
   */
  async repoint(
    organisationId: number,
    fromSkillId: number,
    toSkillId: number,
    trx?: TransactionClientContract
  ): Promise<void> {
    if (fromSkillId === toSkillId) {
      return
    }

    await this.within(trx, async (client) => {
      const parents = await this.parentIds(client, organisationId)
      for (const link of [CLASS_SKILLS, STAGE_SKILLS]) {
        const parentIds = link === CLASS_SKILLS ? parents.classIds : parents.stageIds
        if (parentIds.length === 0) {
          continue
        }

        const colliding = await client
          .from(link.table)
          .whereIn(link.parentColumn, parentIds)
          .where('skill_bank_skill_id', toSkillId)
          .select(link.parentColumn)
        const collidingIds = colliding.map((row) => Number(row[link.parentColumn]))
        if (collidingIds.length > 0) {
          await client
            .from(link.table)
            .whereIn(link.parentColumn, collidingIds)
            .where('skill_bank_skill_id', fromSkillId)
            .delete()
        }

        await client
          .from(link.table)
          .whereIn(link.parentColumn, parentIds)
          .where('skill_bank_skill_id', fromSkillId)
          .update({ skill_bank_skill_id: toSkillId })

        if (link === STAGE_SKILLS) {
          await this.compactStages(client, collidingIds)
        }
      }
    })
  }

  /** Removes `skillId` from the organisation's classes and stages. */
  async remove(
    organisationId: number,
    skillId: number,
    trx?: TransactionClientContract
  ): Promise<void> {
    await this.within(trx, async (client) => {
      const { classIds, stageIds } = await this.parentIds(client, organisationId)
      if (classIds.length > 0) {
        await client
          .from(CLASS_SKILLS.table)
          .whereIn(CLASS_SKILLS.parentColumn, classIds)
          .where('skill_bank_skill_id', skillId)
          .delete()
      }
      if (stageIds.length === 0) {
        return
      }

      const affected = await client
        .from(STAGE_SKILLS.table)
        .whereIn(STAGE_SKILLS.parentColumn, stageIds)
        .where('skill_bank_skill_id', skillId)
        .select(STAGE_SKILLS.parentColumn)
      const affectedStageIds = affected.map((row) => Number(row[STAGE_SKILLS.parentColumn]))
      if (affectedStageIds.length === 0) {
        return
      }

      await client
        .from(STAGE_SKILLS.table)
        .whereIn(STAGE_SKILLS.parentColumn, affectedStageIds)
        .where('skill_bank_skill_id', skillId)
        .delete()
      await this.compactStages(client, affectedStageIds)
    })
  }

  protected async within(
    trx: TransactionClientContract | undefined,
    work: (client: TransactionClientContract) => Promise<void>
  ) {
    if (trx) {
      return work(trx)
    }
    return db.transaction(work)
  }

  protected async parentIds(client: TransactionClientContract, organisationId: number) {
    const classes = await client
      .from('curriculum_classes')
      .where('organisation_id', organisationId)
      .select('id')
    const stages = await client
      .from('curriculum_stages')
      .join('curricula', 'curricula.id', 'curriculum_stages.curriculum_id')
      .where('curricula.organisation_id', organisationId)
      .select('curriculum_stages.id')
    return {
      classIds: classes.map((row) => Number(row.id)),
      stageIds: stages.map((row) => Number(row.id)),
    }
  }

  /** Closes the position gaps a deleted stage skill leaves behind. */
  protected async compactStages(client: TransactionClientContract, stageIds: number[]) {
    for (const stageId of new Set(stageIds)) {
      await this.positions.compact(
        CurriculumStageSkill.query().where('curriculumStageId', stageId),
        client
      )
    }
  }
}
