import { BaseSchema } from '@adonisjs/lucid/schema'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Activity tags were added per school (1787000000008/9) while the rest of the
 * activity bank moved to organisations (1795779436881/8411). Bring the tags
 * along: add `organisation_id`, fill it from the tag's school, fold tags with
 * the same name inside an organisation into one (repointing their links), then
 * drop `school_id`.
 *
 * Dropping a column with a foreign key makes SQLite rebuild the table, and
 * dropping the old copy with foreign keys enforced would cascade-delete every
 * tag link. As in 1795779438411, enforcement is turned off around one
 * transaction and the foreign keys are checked before it commits.
 */
export default class extends BaseSchema {
  static disableTransactions = true

  async up() {
    this.defer(async (db) => {
      await db.rawQuery('PRAGMA foreign_keys = OFF')

      try {
        await db.transaction(async (trx) => {
          const [pragma] = await trx.rawQuery('PRAGMA foreign_keys')
          if (Number(pragma?.foreign_keys) !== 0) {
            throw new Error('Foreign key enforcement must be off before rebuilding activity tags')
          }

          await trx.rawQuery(
            'ALTER TABLE `school_activity_tags` ADD COLUMN `organisation_id` integer NULL REFERENCES `organisations` (`id`) ON DELETE CASCADE'
          )
          await trx.rawQuery(
            'UPDATE school_activity_tags SET organisation_id = (SELECT organisation_id FROM schools WHERE schools.id = school_activity_tags.school_id)'
          )

          const orphans = await trx
            .from('school_activity_tags')
            .whereNull('organisation_id')
            .count('* as total')
          if (Number(orphans[0].total) > 0) {
            throw new Error('Some activity tags belong to a school with no organisation')
          }

          await this.mergeDuplicates(trx)

          await trx.schema.alterTable('school_activity_tags', (table) => {
            table.dropColumn('school_id')
          })
          await trx.schema.alterTable('school_activity_tags', (table) => {
            table.dropNullable('organisation_id')
            table.index(['organisation_id'], 'school_activity_tags_organisation_index')
          })

          const violations = await trx.rawQuery('PRAGMA foreign_key_check')
          if (violations.length > 0) {
            throw new Error(`Foreign key violations after rebuild: ${JSON.stringify(violations)}`)
          }
        })
      } finally {
        await db.rawQuery('PRAGMA foreign_keys = ON')
      }
    })
  }

  async down() {
    throw new Error('Irreversible: activity tags merged per organisation')
  }

  /**
   * Two schools in one organisation may each have made a tag called "Fun".
   * Keep the oldest (an active one if there is one), move the others' links
   * onto it and delete them.
   */
  protected async mergeDuplicates(trx: TransactionClientContract) {
    const tags = await trx
      .from('school_activity_tags')
      .select('id', 'organisation_id', 'name', 'is_active')
      .orderBy('is_active', 'desc')
      .orderBy('id', 'asc')

    const survivors = new Map<string, number>()
    for (const tag of tags) {
      const key = `${tag.organisation_id}:${String(tag.name).trim().toLowerCase()}`
      const survivorId = survivors.get(key)
      if (survivorId === undefined) {
        survivors.set(key, Number(tag.id))
        continue
      }

      // Links the survivor already has would become duplicate pairs: drop them.
      await trx
        .from('school_activity_tag_links')
        .where('school_activity_tag_id', tag.id)
        .whereIn(
          'school_activity_id',
          trx
            .from('school_activity_tag_links')
            .where('school_activity_tag_id', survivorId)
            .select('school_activity_id')
        )
        .delete()
      await trx
        .from('school_activity_tag_links')
        .where('school_activity_tag_id', tag.id)
        .update({ school_activity_tag_id: survivorId })
      await trx.from('school_activity_tags').where('id', tag.id).delete()
    }
  }
}
