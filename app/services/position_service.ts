import type { LucidRow, ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

type PositionedRow = LucidRow & { position: number }
// The query is matched to its own model by the caller, so it carries any type here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SiblingsQuery = ModelQueryBuilderContract<any, any>

/**
 * Keeps the `position` column of an ordered list of sibling rows (rows that
 * share one parent column) contiguous: 1..n with no gaps.
 */
export default class PositionService {
  /**
   * Swaps `row` with the sibling just before ('earlier') or after ('later') it.
   * Does nothing at either end of the list. Binds `row` to `trx`, so callers
   * must not save the same instance again once the transaction has committed.
   */
  async move(
    row: PositionedRow,
    siblings: SiblingsQuery,
    direction: 'earlier' | 'later',
    trx: TransactionClientContract
  ): Promise<void> {
    const earlier = direction === 'earlier'
    const neighbour = (await siblings
      .useTransaction(trx)
      .where('position', earlier ? '<' : '>', row.position)
      .orderBy('position', earlier ? 'desc' : 'asc')
      .first()) as PositionedRow | null

    if (!neighbour) {
      return
    }

    const own = row.position
    row.useTransaction(trx)
    neighbour.useTransaction(trx)
    row.position = neighbour.position
    neighbour.position = own
    await row.save()
    await neighbour.save()
  }

  /**
   * Renumbers the siblings 1..n in their current order, closing any gap left
   * by a delete.
   */
  async compact(siblings: SiblingsQuery, trx: TransactionClientContract): Promise<void> {
    const rows = (await siblings.useTransaction(trx).orderBy('position')) as PositionedRow[]

    for (const [index, row] of rows.entries()) {
      if (row.position !== index + 1) {
        row.useTransaction(trx)
        row.position = index + 1
        await row.save()
      }
    }
  }
}
