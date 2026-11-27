import type { LucidRow, ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

type PositionedRow = LucidRow & { id: number; position: number }
// The query is matched to its own model by the caller, so it carries any type here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SiblingsQuery = ModelQueryBuilderContract<any, any>

function tableOf(row: PositionedRow): string {
  return (row.constructor as unknown as { table: string }).table
}

/**
 * Keeps the `position` column of an ordered list of sibling rows (rows that
 * share one parent column) contiguous: 1..n with no gaps.
 */
export default class PositionService {
  /**
   * Swaps `row` with the sibling just before ('earlier') or after ('later') it.
   * Does nothing at either end of the list. `row` is not bound to `trx`; its
   * in-memory position is updated to match.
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
    // Written by id through the transaction, so neither instance is bound to it.
    const table = tableOf(row)
    await trx.from(table).where('id', row.id).update({ position: neighbour.position })
    await trx.from(table).where('id', neighbour.id).update({ position: own })
    row.position = neighbour.position
    neighbour.position = own
  }

  /**
   * Renumbers the siblings 1..n in their current order, closing any gap left
   * by a delete.
   */
  async compact(siblings: SiblingsQuery, trx: TransactionClientContract): Promise<void> {
    const rows = (await siblings.useTransaction(trx).orderBy('position')) as PositionedRow[]

    for (const [index, row] of rows.entries()) {
      if (row.position !== index + 1) {
        await trx
          .from(tableOf(row))
          .where('id', row.id)
          .update({ position: index + 1 })
        row.position = index + 1
      }
    }
  }
}
