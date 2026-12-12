import { BaseSchema } from '@adonisjs/lucid/schema'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { linkClassesToCurriculum } from '#services/class_curriculum_linker'

const INSTANCE_INDEX = 'swimming_classes_instance_unique'

/**
 * Release 2: a scheduled class is an instance of a curriculum class. Adds
 * `swimming_classes.curriculum_class_id`, links every existing class to the
 * same-named curriculum class in its Level's curriculum (deleting the one
 * unused orphan), then makes the column NOT NULL and adds the instance key
 * (school, term, Level, curriculum class), unique among non-cancelled classes.
 *
 * SQLite changes nullability by rebuilding the table; with foreign keys
 * enforced, dropping the original would cascade into class_lessons,
 * class_skills and enrollments. `PRAGMA foreign_keys` cannot change inside a
 * transaction, so this migration manages its own (see
 * 1795779438411_drop_school_scope_from_banks).
 */
export default class extends BaseSchema {
  static disableTransactions = true

  async up() {
    this.defer(async (db) => {
      await this.withoutForeignKeys(db, async (trx) => {
        await trx.schema.alterTable('swimming_classes', (table) => {
          table
            .integer('curriculum_class_id')
            .unsigned()
            .nullable()
            .references('id')
            .inTable('curriculum_classes')
            .onDelete('RESTRICT')
        })

        const report = await linkClassesToCurriculum(trx)
        console.log(
          `Linked ${report.linked} classes to curriculum classes; deleted ${report.deleted.length}${
            report.deleted.length > 0 ? `: ${report.deleted.join(', ')}` : ''
          }.`
        )
        if (report.differences.length > 0) {
          console.log(
            `Classes whose own content differs from their curriculum class (${report.differences.length}):`
          )
          for (const line of report.differences) {
            console.log(`  ${line}`)
          }
        }

        await trx.schema.alterTable('swimming_classes', (table) => {
          table.dropNullable('curriculum_class_id')
        })
        await trx.rawQuery(
          `CREATE UNIQUE INDEX ${INSTANCE_INDEX} ON swimming_classes (school_id, term_id, level_id, curriculum_class_id) WHERE cancelled_at IS NULL`
        )
      })
    })
  }

  async down() {
    this.defer(async (db) => {
      await this.withoutForeignKeys(db, async (trx) => {
        await trx.rawQuery(`DROP INDEX IF EXISTS ${INSTANCE_INDEX}`)
        await trx.schema.alterTable('swimming_classes', (table) => {
          table.dropColumn('curriculum_class_id')
        })
      })
    })
  }

  protected async withoutForeignKeys(
    db: Parameters<Parameters<BaseSchema['defer']>[0]>[0],
    work: (trx: TransactionClientContract) => Promise<void>
  ) {
    await db.rawQuery('PRAGMA foreign_keys = OFF')
    try {
      await db.transaction(async (trx) => {
        const [pragma] = await trx.rawQuery('PRAGMA foreign_keys')
        if (Number(pragma?.foreign_keys) !== 0) {
          throw new Error('Foreign key enforcement must be off before rebuilding swimming_classes')
        }

        await work(trx)

        const violations = await trx.rawQuery('PRAGMA foreign_key_check')
        if (violations.length > 0) {
          throw new Error(`Foreign key violations after rebuild: ${JSON.stringify(violations)}`)
        }
      })
    } finally {
      await db.rawQuery('PRAGMA foreign_keys = ON')
    }
  }
}
