import { BaseTransformer } from '@adonisjs/core/transformers'
import type Plan from '#models/plan'
import type SchoolPlanSetting from '#models/school_plan_setting'

function formatCedis(minorUnits: number): string {
  return `GHS ${(minorUnits / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

/**
 * A plan on the Plans menu, seen from one school: its organisation-wide price
 * plus that school's own price and availability. Needs `schoolPlanSettings`
 * preloaded for the school (absent = the plan's price, on sale).
 */
export default class PlanTransformer extends BaseTransformer<Plan> {
  constructor(
    resource: Plan,
    protected schoolId: number
  ) {
    super(resource)
  }

  private setting(): SchoolPlanSetting | undefined {
    const preloaded = this.resource.$preloaded as { schoolPlanSettings?: SchoolPlanSetting[] }
    return (preloaded.schoolPlanSettings ?? []).find((row) => row.schoolId === this.schoolId)
  }

  toObject() {
    const setting = this.setting()
    const schoolFee = setting?.fee ?? null
    const price = schoolFee ?? this.resource.defaultFee

    return {
      ...this.pick(this.resource, ['id', 'levelId', 'name', 'lessonsPerCycle', 'position']),
      isActive: this.resource.isActive,
      // What this school charges: its own price, else the plan's.
      price: { raw: price, formatted: formatCedis(price) },
      hasSchoolPrice: schoolFee !== null,
      availableAtSchool: setting?.available ?? true,
    }
  }

  /** The create/edit form's values; prices in cedis as typed. */
  forEdit() {
    const setting = this.setting()

    return {
      ...this.pick(this.resource, ['id', 'levelId', 'name', 'lessonsPerCycle', 'position']),
      description: this.resource.description,
      price: this.resource.defaultFee / 100,
      schoolPrice: setting?.fee === null || setting?.fee === undefined ? null : setting.fee / 100,
      availableAtSchool: setting?.available ?? true,
      isActive: this.resource.isActive,
    }
  }
}
