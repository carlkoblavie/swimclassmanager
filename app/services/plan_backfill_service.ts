import { randomUUID } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

export type PlanBackfillSummary = {
  /** Plans created (one per level that didn't already have one). */
  created: number
  plansSkipped: number
  schoolPlanSettingsCreated: number
  schoolPlanSettingsSkipped: number
  enrollmentPlansCreated: number
  enrollmentPlansSkipped: number
  /** Enrolments that couldn't get an enrollment_plans row because term_id is null. */
  enrollmentsSkippedNoTerm: number
}

type PlanRow = {
  id: number
  lessons_per_cycle: number
}

function nowTimestamp() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

/**
 * Seeds one Plan per existing Level that doesn't have one yet (name,
 * lessons_per_cycle = classes_count, default_fee, description copied from the
 * level), mirrors each level's school_level_settings into
 * school_plan_settings, and gives every enrolment on that level an
 * enrollment_plans row for its term.
 *
 * Idempotent: a level that already has a plan is left alone, a school/plan
 * pairing that already has a school_plan_settings row is left alone, and an
 * enrolment that already has an enrollment_plans row for its term is left
 * alone. Running it twice creates nothing new the second time.
 *
 * Works against a raw query client (not Lucid models) so it can run from
 * inside a migration's `this.defer`, which hands the callback a
 * `QueryClientContract`, not the app container. Always wraps its work in a
 * transaction (a new one by default, or a savepoint when `client` is already
 * inside one), so a partial failure never leaves a half-seeded level.
 */
export default class PlanBackfillService {
  async backfill(
    organisationId?: number,
    client?: QueryClientContract
  ): Promise<PlanBackfillSummary> {
    const queryClient = client ?? db
    return queryClient.transaction((trx) => this.run(trx, organisationId))
  }

  private async run(
    trx: QueryClientContract,
    organisationId?: number
  ): Promise<PlanBackfillSummary> {
    const summary: PlanBackfillSummary = {
      created: 0,
      plansSkipped: 0,
      schoolPlanSettingsCreated: 0,
      schoolPlanSettingsSkipped: 0,
      enrollmentPlansCreated: 0,
      enrollmentPlansSkipped: 0,
      enrollmentsSkippedNoTerm: 0,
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
    if (organisationId) {
      levelsQuery.where('programs.organisation_id', organisationId)
    }
    const levels = await levelsQuery

    for (const level of levels) {
      const plan = await this.planForLevel(trx, level, summary)
      await this.backfillSchoolPlanSettings(trx, level.id, plan, summary)
      await this.backfillEnrollmentPlans(trx, level.id, plan, summary)
    }

    return summary
  }

  /** Returns the level's existing plan, or creates one and returns that. */
  private async planForLevel(
    trx: QueryClientContract,
    level: {
      id: number
      public_id: string | null
      name: string
      description: string | null
      classes_count: number | null
      default_fee: number
      organisation_id: number
    },
    summary: PlanBackfillSummary
  ): Promise<PlanRow> {
    const existing = await trx.from('plans').where('level_id', level.id).first()
    if (existing) {
      summary.plansSkipped += 1
      return existing as PlanRow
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
      is_active: true,
      legacy_level_public_id: level.public_id,
      created_at: now,
      updated_at: now,
    })
    summary.created += 1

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
