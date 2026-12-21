import db from '@adonisjs/lucid/services/db'
import type { Infer } from '@vinejs/vine/types'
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
    plan.isActive = true
    return this.save(plan, data, schoolId)
  }

  async update(plan: Plan, data: PlanData, schoolId: number): Promise<Plan> {
    return this.save(plan, data, schoolId)
  }

  /**
   * Delete a plan nobody has bought; one with enrolments or purchases
   * against it is deactivated instead (taken off sale, history kept).
   */
  async destroy(plan: Plan): Promise<'deleted' | 'deactivated'> {
    const [enrollmentPlan, purchaseItem] = await Promise.all([
      db.from('enrollment_plans').where('plan_id', plan.id).first(),
      db.from('purchase_items').where('plan_id', plan.id).first(),
    ])
    if (enrollmentPlan || purchaseItem) {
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
