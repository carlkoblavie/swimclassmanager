import Level from '#models/level'
import type Plan from '#models/plan'
import type School from '#models/school'
import type SchoolLevelSetting from '#models/school_level_setting'
import type SchoolPlanSetting from '#models/school_plan_setting'

/**
 * One sellable thing a customer can buy for a school: either a Plan (priced,
 * lessons-per-cycle) or — for a level that has no active plan yet — the
 * level itself, priced and timed the way the catalog always has been.
 *
 * `level` is always the owning Level, so a consumer that only cares about
 * enrolment + capacity (Task 1.4) can ignore `plan` entirely. `fee` is
 * already resolved to the effective price in minor units, and
 * `lessonsPerCycle` to the effective lesson allowance.
 */
export type CatalogEntry = {
  /** The id this entry is shown/looked-up under: a plan's legacy level id
   * when it has one, else the plan's own public id, else (no plan) the
   * level's public id. */
  publicId: string
  level: Level
  plan: Plan | null
  fee: number
  /** Null only for a plan-less level whose own `classesCount` is unset —
   * mirrors the level's nullable column so today's display is unchanged. */
  lessonsPerCycle: number | null
}

/**
 * Single source of truth for "what can this school sell, and what does a
 * given public id resolve to" — shared by the public catalog
 * (CustomerCatalogService) and, from Task 1.4, the purchase flow.
 */
export default class PlanCatalogLookup {
  /**
   * Every sellable entry across the school's organisation, or — with
   * `programId` — just the entries for that one program's levels (the
   * public single-program endpoint does not need to load every other
   * program's levels/plans to answer one program's request). One entry per
   * available plan for a level that has active plans, or one level-based
   * entry for a level with none (today's behaviour, preserved). Levels
   * hidden for the school (school_level_settings.available === false) are
   * skipped entirely, plans included.
   */
  async sellableEntries(
    school: School,
    options: { programId?: number } = {}
  ): Promise<CatalogEntry[]> {
    const levels = await this.activeLevelsQuery(school, options)
    return levels.flatMap((level) => this.entriesForLevel(level))
  }

  /**
   * Resolve each given public id — a plan's own public id, a plan's
   * legacy_level_public_id, or (for a plan-less level) the level's own
   * public id — against the school's sellable entries. An id with no
   * sellable match (unknown, or hidden/unavailable) is omitted from the
   * result map.
   */
  async resolve(school: School, publicIds: string[]): Promise<Map<string, CatalogEntry>> {
    const entries = await this.sellableEntries(school)
    const byLookupId = new Map<string, CatalogEntry>()
    for (const entry of entries) {
      if (entry.plan) {
        byLookupId.set(entry.plan.publicId, entry)
        if (entry.plan.legacyLevelPublicId) {
          byLookupId.set(entry.plan.legacyLevelPublicId, entry)
        }
      } else if (entry.level.publicId) {
        byLookupId.set(entry.level.publicId, entry)
      }
    }

    const resolved = new Map<string, CatalogEntry>()
    for (const publicId of publicIds) {
      const entry = byLookupId.get(publicId)
      if (entry) {
        resolved.set(publicId, entry)
      }
    }
    return resolved
  }

  // Active levels (program active, org-scoped, and optionally narrowed to
  // one program), each with its own school-scoped availability setting and
  // its active plans (each with their own school-scoped plan setting)
  // preloaded. Stages are preloaded too — only the catalog display needs
  // them (stageCount), but loading them here costs nothing and keeps every
  // caller on one query shape.
  private activeLevelsQuery(school: School, options: { programId?: number }) {
    const query = Level.query()
      .withScopes((scopes) => scopes.forOrganisation(school.organisationId))
      .whereHas('program', (programQuery) => programQuery.withScopes((scopes) => scopes.active()))
      .preload('schoolLevelSettings', (settingsQuery) => settingsQuery.where('schoolId', school.id))
      .preload('stages', (stagesQuery) => stagesQuery.orderBy('position'))
      .preload('plans', (plansQuery) =>
        plansQuery
          .where('isActive', true)
          .preload('schoolPlanSettings', (settingsQuery) =>
            settingsQuery.where('schoolId', school.id)
          )
          .orderBy('position')
          .orderBy('id')
      )
      .orderBy('id')

    if (options.programId !== undefined) {
      query.where('programId', options.programId)
    }

    return query
  }

  // A level hidden for the school sells nothing — neither itself nor any of
  // its plans. Otherwise: one entry per available plan, or (no active
  // plans at all) a single entry built from the level, exactly as before
  // plans existed.
  private entriesForLevel(level: Level): CatalogEntry[] {
    const preloaded = level.$preloaded as {
      schoolLevelSettings?: SchoolLevelSetting[]
      plans?: Plan[]
    }
    const levelSetting = (preloaded.schoolLevelSettings ?? [])[0]
    if (levelSetting?.available === false) {
      return []
    }

    const plans = preloaded.plans ?? []
    if (plans.length === 0) {
      return [
        {
          publicId: level.publicId ?? '',
          level,
          plan: null,
          fee: levelSetting?.fee ?? level.defaultFee,
          lessonsPerCycle: level.classesCount,
        },
      ]
    }

    const entries: CatalogEntry[] = []
    for (const plan of plans) {
      const entry = this.entryForPlan(plan, level)
      if (entry) {
        entries.push(entry)
      }
    }
    return entries
  }

  private entryForPlan(plan: Plan, level: Level): CatalogEntry | null {
    const preloaded = plan.$preloaded as { schoolPlanSettings?: SchoolPlanSetting[] }
    const planSetting = (preloaded.schoolPlanSettings ?? [])[0]
    if (planSetting?.available === false) {
      return null
    }

    return {
      publicId: plan.legacyLevelPublicId ?? plan.publicId,
      level,
      plan,
      fee: planSetting?.fee ?? plan.defaultFee,
      lessonsPerCycle: plan.lessonsPerCycle,
    }
  }
}
