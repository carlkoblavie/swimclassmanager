import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import Program from '#models/program'
import SwimYear from '#models/swim_year'
import type School from '#models/school'
import type LevelStage from '#models/level_stage'
import type Term from '#models/term'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import type { CatalogEntry } from '#services/plan_catalog_lookup'

function money(minorUnits: number) {
  return {
    raw: minorUnits,
    currency: 'GHS',
    formatted: `GHS ${(minorUnits / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
  }
}

// A catalogue entry's display name. Pre-merge/pre-rename plans are named
// exactly like their level (the plan backfill's doing), so they still show
// exactly as today. After a level merge + rename, a plan's name ("Half")
// differs from its level's new name ("Watersmart"), so the level name is
// prefixed to disambiguate: "Watersmart · Half".
function storeLabel(levelName: string, planName: string): string {
  const trimmedPlanName = planName.trim()
  return trimmedPlanName === levelName.trim() ? trimmedPlanName : `${levelName} · ${planName}`
}

function dateOut(value: DateTime) {
  return {
    raw: value.toISODate() ?? '',
    formatted: value.toFormat('d LLL yyyy'),
  }
}

const BILLABLE_TERMS_COUNT = 1

/**
 * Read model for the public customer purchase page: a school's available
 * levels (plans) grouped by program, priced with the school's effective fee,
 * alongside the current/upcoming swim year and its billable term.
 *
 * Which levels/plans are sellable, and at what price, is resolved once by
 * PlanCatalogLookup (also used by the purchase flow) — this service only
 * shapes that into the program/level/plan cards the API returns.
 */
@inject()
export default class CustomerCatalogService {
  constructor(protected lookup: PlanCatalogLookup) {}

  /** All active programs that have at least one available level for the school. */
  async plansFor(school: School) {
    const [programs, entries] = await Promise.all([
      this.activeProgramsQuery(school).orderBy('name'),
      this.lookup.sellableEntries(school),
    ])

    const entriesByProgramId = this.groupByProgramId(entries)
    const programCards = programs
      .map((program) => this.programCard(program, entriesByProgramId.get(program.id) ?? []))
      .filter((program) => program.levels.length > 0)

    return {
      school: this.schoolBlock(school),
      swimYear: await this.currentSwimYear(school),
      programs: programCards,
    }
  }

  /** One active program (by public id) with its available levels. */
  async programPlanFor(school: School, programPublicId: string) {
    const program = await this.activeProgramsQuery(school)
      .where('publicId', programPublicId)
      .firstOrFail()

    const entries = await this.lookup.sellableEntries(school, { programId: program.id })

    return {
      school: this.schoolBlock(school),
      swimYear: await this.currentSwimYear(school),
      program: this.programCard(program, entries),
    }
  }

  private activeProgramsQuery(school: School) {
    return Program.query()
      .withScopes((scopes) => scopes.forOrganisation(school.organisationId))
      .withScopes((scopes) => scopes.active())
  }

  private groupByProgramId(entries: CatalogEntry[]): Map<number, CatalogEntry[]> {
    const map = new Map<number, CatalogEntry[]>()
    for (const entry of entries) {
      const existing = map.get(entry.level.programId)
      if (existing) {
        existing.push(entry)
      } else {
        map.set(entry.level.programId, [entry])
      }
    }
    return map
  }

  private schoolBlock(school: School) {
    return {
      name: school.name,
      slug: school.slug,
      organisationSlug: school.organisation?.slug ?? '',
    }
  }

  private programCard(program: Program, entries: CatalogEntry[]) {
    const levels = entries.map((entry) => this.levelCard(entry))
    const plans = entries.map((entry) => this.planCard(entry))

    return {
      publicId: program.publicId,
      name: program.name,
      description: program.description,
      levels,
      plans,
    }
  }

  // One catalogue card per sellable plan: the plan's own name/description
  // (falling back to the level's description when the plan has none).
  // Code/ageGroup/audience/capacity/stageCount come from the owning level.
  private levelCard(entry: CatalogEntry) {
    const { level, plan } = entry
    const preloaded = level.$preloaded as { stages?: LevelStage[] }

    return {
      publicId: entry.publicId,
      code: level.code,
      name: storeLabel(level.name, plan.name),
      description: plan.description ?? level.description,
      ageGroup: level.ageGroup,
      audience: level.audience,
      fee: money(entry.fee),
      capacity: level.capacity,
      lessonsToComplete: entry.lessonsPerCycle,
      stageCount: (preloaded.stages ?? []).length,
    }
  }

  private planCard(entry: CatalogEntry) {
    const plan = entry.plan
    return {
      publicId: plan.publicId,
      levelPublicId: entry.level.publicId,
      name: storeLabel(entry.level.name, plan.name),
      fee: money(entry.fee),
      lessonsPerCycle: plan.lessonsPerCycle,
    }
  }

  // The swim year the customer buys into: the ongoing one, else the next
  // upcoming. Customer checkout currently bills exactly one term.
  private async currentSwimYear(school: School) {
    const today = DateTime.now().toISODate()!
    const swimYears = await SwimYear.query()
      .where('schoolId', school.id)
      .where('endsOn', '>=', today)
      .preload('terms', (termsQuery) => termsQuery.orderBy('position'))
      .orderBy('startsOn')

    const swimYear = swimYears.find((year) => year.status === 'current') ?? swimYears[0]
    if (!swimYear) {
      return null
    }

    const preloaded = swimYear.$preloaded as { terms?: Term[] }
    const billableTerms = (preloaded.terms ?? []).slice(0, BILLABLE_TERMS_COUNT)
    return {
      name: swimYear.name,
      status: swimYear.status,
      startsOn: dateOut(swimYear.startsOn),
      endsOn: dateOut(swimYear.endsOn),
      terms: billableTerms.map((term) => ({
        id: term.id,
        name: term.name,
        startsOn: dateOut(term.startsOn),
        endsOn: dateOut(term.endsOn),
      })),
    }
  }
}
