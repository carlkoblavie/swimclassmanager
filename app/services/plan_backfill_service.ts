import { randomUUID } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

export type PlanBackfillOptions = {
  /** Limit the backfill to one organisation. */
  organisationId?: number
  /**
   * Query client to run on (a migration's deferred client, for example). The
   * work runs in a transaction on it, or a savepoint if it is already in one.
   */
  client?: QueryClientContract
  /**
   * Create a plan for each level that has none. Off by default: a level with
   * no plan is deliberately not on the website (new levels start that way,
   * and an admin may have deleted an unsold plan). Only the deploy seeding
   * turns this on unconditionally.
   */
  createPlans?: boolean
  /** With createPlans: create the plans active (on sale). Off by default. */
  activate?: boolean
  /**
   * With createPlans: also create plans for levels whose default fee is 0.
   * Off by default, since a fee-0 level has never been priced.
   */
  includeFreeLevels?: boolean
  /** Work out what would happen, then roll everything back. */
  dryRun?: boolean
}

export type PlanBackfillSummary = {
  /** Plans created (one per level that didn't already have one). */
  created: number
  /** Names of the levels a plan was (or, in a dry run, would be) created for. */
  createdForLevels: string[]
  plansSkipped: number
  /** Levels with no plan that were left without one because createPlans was off. */
  levelsWithoutPlan: number
  /** Names of plan-less levels with a default fee of 0 that createPlans skipped. */
  freeLevelsSkipped: string[]
  schoolPlanSettingsCreated: number
  schoolPlanSettingsSkipped: number
  enrollmentPlansCreated: number
  enrollmentPlansSkipped: number
  /** Enrolments that couldn't get an enrollment_plans row because term_id is null. */
  enrollmentsSkippedNoTerm: number
  /** Enrolments on a level that has (and got) no plan, so no enrollment_plans row. */
  enrollmentsSkippedNoPlan: number
}

type PlanRow = {
  id: number
  lessons_per_cycle: number
}

type LevelRow = {
  id: number
  public_id: string | null
  name: string
  description: string | null
  classes_count: number | null
  default_fee: number
  organisation_id: number
}

function nowTimestamp() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

/**
 * Fills the plan tables from the level-era data.
 *
 * `seedForDeploy` is the one-off seeding that migration 1795800000020 runs:
 * one active Plan per Level that doesn't have one yet (name,
 * lessons_per_cycle = classes_count, default_fee, description copied from the
 * level, legacy id = the level's public id), whatever its fee.
 *
 * `backfill` is what `plans:backfill` runs afterwards. By default it creates
 * no plans: it only mirrors school_level_settings into school_plan_settings
 * for levels that already have a plan, and gives every enrolment on such a
 * level an enrollment_plans row for its term (catching enrolments taken
 * during the deploy window). `createPlans` opts in to creating plans, and
 * even then skips fee-0 levels and creates the plans inactive unless told
 * otherwise.
 *
 * Idempotent: a school/plan pairing that already has a school_plan_settings
 * row is left alone, and an enrolment that already has an enrollment_plans
 * row for its term is left alone.
 *
 * Works against a raw query client (not Lucid models) so it can run from
 * inside a migration's `this.defer`, which hands the callback a
 * `QueryClientContract`, not the app container. Because migration 020
 * imports this file, every query here must keep working against the schema
 * as it stood at migration 020 (plans, school_plan_settings and
 * enrollment_plans as created by 017-019; no purchase_items.plan_id yet).
 * Always wraps its work in a transaction (a savepoint when `client` is
 * already inside one), so a partial failure never leaves a half-seeded level.
 */
export default class PlanBackfillService {
  /** The deploy seeding: an active plan for every plan-less level. */
  async seedForDeploy(
    organisationId?: number,
    client?: QueryClientContract
  ): Promise<PlanBackfillSummary> {
    return this.backfill({
      organisationId,
      client,
      createPlans: true,
      activate: true,
      includeFreeLevels: true,
    })
  }

  async backfill(options: PlanBackfillOptions = {}): Promise<PlanBackfillSummary> {
    const queryClient = options.client ?? db
    const trx = await queryClient.transaction()
    try {
      const summary = await this.run(trx, options)
      if (options.dryRun) {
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
    trx: QueryClientContract,
    options: PlanBackfillOptions
  ): Promise<PlanBackfillSummary> {
    const summary: PlanBackfillSummary = {
      created: 0,
      createdForLevels: [],
      plansSkipped: 0,
      levelsWithoutPlan: 0,
      freeLevelsSkipped: [],
      schoolPlanSettingsCreated: 0,
      schoolPlanSettingsSkipped: 0,
      enrollmentPlansCreated: 0,
      enrollmentPlansSkipped: 0,
      enrollmentsSkippedNoTerm: 0,
      enrollmentsSkippedNoPlan: 0,
    }

    const levelsQuery = trx
      .from('levels')
      .join('programs', 'programs.id', 'levels.program_id')
      .select(
        'levels.id as id',
        'levels.public_id as public_id',
        'levels.name as name',
        'levels.description as description',
        'levels.classes_count as classes_count',
        'levels.default_fee as default_fee',
        'programs.organisation_id as organisation_id'
      )
      .orderBy('levels.id')
    if (options.organisationId) {
      levelsQuery.where('programs.organisation_id', options.organisationId)
    }
    const levels: LevelRow[] = await levelsQuery

    for (const level of levels) {
      const plan = await this.planForLevel(trx, level, options, summary)
      if (!plan) {
        const [row] = await trx
          .from('enrollments')
          .where('level_id', level.id)
          .count('* as total')
        summary.enrollmentsSkippedNoPlan += Number(row.total)
        continue
      }
      await this.backfillSchoolPlanSettings(trx, level.id, plan, summary)
      await this.backfillEnrollmentPlans(trx, level.id, plan, summary)
    }

    return summary
  }

  /**
   * Returns the level's existing plan (the one carrying the level's legacy id
   * first, then by position), creates one when the options allow, or returns
   * null.
   */
  private async planForLevel(
    trx: QueryClientContract,
    level: LevelRow,
    options: PlanBackfillOptions,
    summary: PlanBackfillSummary
  ): Promise<PlanRow | null> {
    const existing = await trx
      .from('plans')
      .where('level_id', level.id)
      .orderByRaw('case when legacy_level_public_id = ? then 0 else 1 end', [
        level.public_id ?? '',
      ])
      .orderBy('position')
      .orderBy('id')
      .first()
    if (existing) {
      summary.plansSkipped += 1
      return existing as PlanRow
    }

    if (!options.createPlans) {
      summary.levelsWithoutPlan += 1
      return null
    }

    if (!options.includeFreeLevels && Number(level.default_fee) === 0) {
      summary.freeLevelsSkipped.push(level.name)
      return null
    }

    const now = nowTimestamp()
    const [id] = await trx.table('plans').insert({
      public_id: randomUUID(),
      organisation_id: level.organisation_id,
      level_id: level.id,
      name: level.name,
      description: level.description,
      // classes_count is nullable on levels; a level with none sells 0 lessons
      // per cycle until someone sets a real allowance on its new plan.
      lessons_per_cycle: level.classes_count ?? 0,
      default_fee: level.default_fee,
      position: 1,
      is_active: options.activate ?? false,
      legacy_level_public_id: level.public_id,
      created_at: now,
      updated_at: now,
    })
    summary.created += 1
    summary.createdForLevels.push(level.name)

    return (await trx.from('plans').where('id', id).first()) as PlanRow
  }

  private async backfillSchoolPlanSettings(
    trx: QueryClientContract,
    levelId: number,
    plan: PlanRow,
    summary: PlanBackfillSummary
  ) {
    const settings = await trx.from('school_level_settings').where('level_id', levelId)

    for (const setting of settings) {
      const existing = await trx
        .from('school_plan_settings')
        .where('school_id', setting.school_id)
        .where('plan_id', plan.id)
        .first()
      if (existing) {
        summary.schoolPlanSettingsSkipped += 1
        continue
      }

      const now = nowTimestamp()
      await trx.table('school_plan_settings').insert({
        school_id: setting.school_id,
        plan_id: plan.id,
        fee: setting.fee,
        available: setting.available,
        created_at: now,
        updated_at: now,
      })
      summary.schoolPlanSettingsCreated += 1
    }
  }

  private async backfillEnrollmentPlans(
    trx: QueryClientContract,
    levelId: number,
    plan: PlanRow,
    summary: PlanBackfillSummary
  ) {
    const enrollments = await trx.from('enrollments').where('level_id', levelId)

    for (const enrollment of enrollments) {
      // enrollment_plans.term_id is required; an enrolment with no cycle yet
      // (reserved but never assigned one) has nothing to snapshot into.
      if (!enrollment.term_id) {
        summary.enrollmentsSkippedNoTerm += 1
        continue
      }

      const existing = await trx
        .from('enrollment_plans')
        .where('enrollment_id', enrollment.id)
        .where('term_id', enrollment.term_id)
        .first()
      if (existing) {
        summary.enrollmentPlansSkipped += 1
        continue
      }

      const purchaseItem = await trx
        .from('purchase_items')
        .where('enrollment_id', enrollment.id)
        .where('level_id', levelId)
        .first()

      const now = nowTimestamp()
      await trx.table('enrollment_plans').insert({
        enrollment_id: enrollment.id,
        term_id: enrollment.term_id,
        plan_id: plan.id,
        price: enrollment.price,
        currency: enrollment.currency,
        lessons_allowed: plan.lessons_per_cycle,
        purchase_item_id: purchaseItem ? purchaseItem.id : null,
        created_at: now,
        updated_at: now,
      })
      summary.enrollmentPlansCreated += 1
    }
  }
}
