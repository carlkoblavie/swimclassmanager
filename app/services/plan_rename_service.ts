import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Plan from '#models/plan'
import PlanRenameException from '#exceptions/plan_rename_exception'
import {
  PLAN_NAME_MIN_LENGTH,
  PLAN_NAME_MAX_LENGTH,
  PLAN_LESSONS_PER_CYCLE_MIN,
  PLAN_LESSONS_PER_CYCLE_MAX,
} from '#validators/plan'

export type PlanRename = {
  planId: number
  name: string
  /** Left as it is when omitted. */
  lessonsPerCycle?: number
}

export type PlanRenameOptions = {
  /** Do the whole rename, report it, then roll everything back. */
  dryRun?: boolean
}

export type PlanRenameChange = {
  planId: number
  nameBefore: string
  nameAfter: string
  lessonsPerCycleBefore: number
  lessonsPerCycleAfter: number
}

export type PlanRenameSummary = {
  changes: PlanRenameChange[]
}

/**
 * Renames one or more plans and, optionally, sets their lessons per cycle —
 * the merge, `levels:merge`, leaves each merged level's plans still named
 * like their old levels (e.g. "Watersmart - Gaia Half"); this command tidies
 * them to a short display name ("Half") afterwards.
 *
 * One transaction. Refuses, changing nothing, when any given plan id does
 * not exist or the given plans span more than one organisation — a rename
 * call is meant for one organisation's plans at a time, so an id that
 * belongs to a different organisation than the rest of the batch is
 * treated the same as a typo.
 */
export default class PlanRenameService {
  async rename(renames: PlanRename[], opts: PlanRenameOptions = {}): Promise<PlanRenameSummary> {
    const trx = await db.transaction()
    try {
      const summary = await this.run(trx, renames)
      if (opts.dryRun) {
        await trx.rollback()
      } else {
        await trx.commit()
      }
      return summary
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  private async run(
    trx: TransactionClientContract,
    renames: PlanRename[]
  ): Promise<PlanRenameSummary> {
    if (renames.length === 0) {
      throw new PlanRenameException(['No plans given.'])
    }

    const problems: string[] = []
    const ids = renames.map((rename) => rename.planId)
    const plans = await Plan.query({ client: trx }).whereIn('id', ids)
    const byId = new Map(plans.map((plan) => [plan.id, plan]))

    for (const id of ids) {
      if (!byId.has(id)) {
        problems.push(`Plan ${id} does not exist.`)
      }
    }

    for (const rename of renames) {
      const trimmedName = rename.name.trim()
      if (trimmedName.length < PLAN_NAME_MIN_LENGTH) {
        problems.push(`Plan ${rename.planId}: name cannot be empty.`)
      } else if (trimmedName.length > PLAN_NAME_MAX_LENGTH) {
        problems.push(
          `Plan ${rename.planId}: name cannot be longer than ${PLAN_NAME_MAX_LENGTH} characters.`
        )
      }
      if (rename.lessonsPerCycle !== undefined) {
        if (
          !Number.isInteger(rename.lessonsPerCycle) ||
          rename.lessonsPerCycle < PLAN_LESSONS_PER_CYCLE_MIN ||
          rename.lessonsPerCycle > PLAN_LESSONS_PER_CYCLE_MAX
        ) {
          problems.push(
            `Plan ${rename.planId}: lessons per cycle must be a whole number between ` +
              `${PLAN_LESSONS_PER_CYCLE_MIN} and ${PLAN_LESSONS_PER_CYCLE_MAX}.`
          )
        }
      }
    }

    if (problems.length === 0) {
      const organisationIds = new Set(plans.map((plan) => plan.organisationId))
      if (organisationIds.size > 1) {
        problems.push(
          `Plans span more than one organisation (${[...organisationIds].sort().join(', ')}); rename them in separate calls.`
        )
      }
    }

    if (problems.length > 0) {
      throw new PlanRenameException(problems)
    }

    const changes: PlanRenameChange[] = []
    for (const rename of renames) {
      const plan = byId.get(rename.planId)!
      const nameBefore = plan.name
      const lessonsPerCycleBefore = plan.lessonsPerCycle

      plan.useTransaction(trx)
      plan.name = rename.name.trim()
      if (rename.lessonsPerCycle !== undefined) {
        plan.lessonsPerCycle = rename.lessonsPerCycle
      }
      await plan.save()

      changes.push({
        planId: plan.id,
        nameBefore,
        nameAfter: plan.name,
        lessonsPerCycleBefore,
        lessonsPerCycleAfter: plan.lessonsPerCycle,
      })
    }

    return { changes }
  }
}
