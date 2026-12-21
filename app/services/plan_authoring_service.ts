import db from '@adonisjs/lucid/services/db'
import type { Infer } from '@vinejs/vine/types'
import PlanAuthoringException from '#exceptions/plan_authoring_exception'
import Plan from '#models/plan'
import SchoolPlanSetting from '#models/school_plan_setting'
import type { planValidator } from '#validators/plan'

type PlanData = Infer<typeof planValidator>

function toMinorUnits(cedis: number): number {
  return Math.round(cedis * 100)
}

/**
 * Writes for the Plans menu: a plan's organisation-wide fields plus the
 * active school's own price and availability, saved together.
 */
export default class PlanAuthoringService {
  async create(data: PlanData, organisationId: number, schoolId: number): Promise<Plan> {
    const plan = new Plan()
    plan.organisationId = organisationId
    return this.save(plan, data, schoolId)
  }

  /**
   * A sold plan keeps its level: enrolments already bought into that cohort.
   * An unsold plan moved to another level drops its legacy level id, so the
   * website's old level id no longer enrols children into the new level.
   */
  async update(plan: Plan, data: PlanData, schoolId: number): Promise<Plan> {
    if (data.levelId !== plan.levelId) {
      if (await this.isSold(plan)) {
        throw new PlanAuthoringException(
          `${plan.name} has been bought, so its cohort level can't change.`
        )
      }
      plan.legacyLevelPublicId = null
    }
    return this.save(plan, data, schoolId)
  }

  /** Whether anyone has bought this plan (an enrolment or purchase references it). */
  async isSold(plan: Plan): Promise<boolean> {
    const [enrollmentPlan, purchaseItem] = await Promise.all([
      db.from('enrollment_plans').where('plan_id', plan.id).first(),
      db.from('purchase_items').where('plan_id', plan.id).first(),
    ])
    return Boolean(enrollmentPlan || purchaseItem)
  }

  /**
   * Delete a plan nobody has bought; one with enrolments or purchases
   * against it is deactivated instead (taken off sale, history kept).
   */
  async destroy(plan: Plan): Promise<'deleted' | 'deactivated'> {
    if (await this.isSold(plan)) {
      plan.isActive = false
      await plan.save()
      return 'deactivated'
    }

    await plan.delete()
    return 'deleted'
  }

  private async save(plan: Plan, data: PlanData, schoolId: number): Promise<Plan> {
    return db.transaction(async (trx) => {
      plan.useTransaction(trx)
      plan.merge({
        levelId: data.levelId,
        name: data.name,
        description: data.description ?? null,
        lessonsPerCycle: data.lessonsPerCycle,
        defaultFee: toMinorUnits(data.price),
        position: data.position ?? plan.position ?? 1,
        isActive: data.isActive ?? false,
      })
      await plan.save()

      await SchoolPlanSetting.updateOrCreate(
        { schoolId, planId: plan.id },
        {
          fee:
            data.schoolPrice === null || data.schoolPrice === undefined
              ? null
              : toMinorUnits(data.schoolPrice),
          available: data.availableAtSchool ?? false,
        },
        { client: trx }
      )

      return plan
    })
  }
}
