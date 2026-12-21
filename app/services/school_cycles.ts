import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { DateTime } from 'luxon'
import Term from '#models/term'

/** A school's cycles (terms of its swim years), earliest first. */
function schoolCycles(schoolId: number, client?: TransactionClientContract) {
  return Term.query(client ? { client } : {})
    .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', schoolId))
    .orderBy('startsOn')
    .orderBy('id')
}

/** The school's cycle whose dates contain `date`, or null between cycles. */
export async function cycleOn(
  schoolId: number,
  date: DateTime,
  client?: TransactionClientContract
): Promise<Term | null> {
  const day = date.toISODate()!
  return schoolCycles(schoolId, client)
    .where('startsOn', '<=', day)
    .where('endsOn', '>=', day)
    .first()
}

/** The cycle running on `date`, else the next one to start; null when none is left. */
export async function currentOrNextCycle(
  schoolId: number,
  date: DateTime,
  client?: TransactionClientContract
): Promise<Term | null> {
  return (
    (await cycleOn(schoolId, date, client)) ??
    (await schoolCycles(schoolId, client).where('startsOn', '>', date.toISODate()!).first())
  )
}

/** The cycle that starts after `term` in the school's calendar, or null when it is the last. */
export async function nextCycle(
  schoolId: number,
  term: Term,
  client?: TransactionClientContract
): Promise<Term | null> {
  return schoolCycles(schoolId, client).where('startsOn', '>', term.startsOn.toISODate()!).first()
}

/**
 * The cycle a purchase on `today` is for: the one running today, else the next one to start
 * (between cycles), else null when every cycle has ended. `terms` are one swim year's.
 */
export function purchaseCycle<T extends Pick<Term, 'startsOn' | 'endsOn'>>(
  terms: T[],
  today: DateTime
): T | null {
  const day = today.toISODate()!
  const sorted = terms.toSorted((a, b) => a.startsOn.toMillis() - b.startsOn.toMillis())
  return (
    sorted.find((term) => term.startsOn.toISODate()! <= day && term.endsOn.toISODate()! >= day) ??
    sorted.find((term) => term.startsOn.toISODate()! > day) ??
    null
  )
}
