import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Programs belong to an organisation. Existing programs are assigned to the one
 * organisation whose schools run them; a program no school runs goes to the
 * first organisation. A program shared by several organisations is ambiguous,
 * so the migration stops rather than guess.
 *
 * `organisation_id` stays nullable at the database level: SQLite cannot tighten
 * a column without rebuilding the table, so presence is enforced by the model
 * and the authoring service instead.
 */
export default class extends BaseSchema {
  protected tableName = 'programs'

  async up() {
    // Raw DDL: knex rebuilds the table to add a foreign key on SQLite, which the
    // foreign keys pointing at `programs` forbid. A nullable referenced column
    // can be added in place.
    this.schema.raw(
      'ALTER TABLE programs ADD COLUMN organisation_id integer REFERENCES organisations (id) ON DELETE CASCADE'
    )

    this.defer(async (db) => {
      const programs = await db.from(this.tableName).select('id', 'name')
      const first = await db.from('organisations').orderBy('id').first()

      for (const program of programs) {
        const rows = await db
          .from('schools')
          .whereIn('id', (query) => {
            query
              .from('swimming_classes')
              .join('levels', 'levels.id', 'swimming_classes.level_id')
              .where('levels.program_id', program.id)
              .select('swimming_classes.school_id')
              .union((union) => {
                union
                  .from('enrollments')
                  .join('levels', 'levels.id', 'enrollments.level_id')
                  .where('levels.program_id', program.id)
                  .select('enrollments.school_id')
              })
          })
          .distinct('organisation_id')
        const ids = rows.map((row: { organisation_id: number }) => row.organisation_id)

        if (ids.length > 1) {
          throw new Error(
            `Program "${program.name}" is used by schools in several organisations; assign it by hand`
          )
        }

        const organisationId = ids[0] ?? first?.id
        if (organisationId) {
          await db.from(this.tableName).where('id', program.id).update({
            organisation_id: organisationId,
          })
        }
      }
    })

    this.schema.raw('DROP INDEX IF EXISTS programs_name_unique')
    this.schema.raw(
      'CREATE UNIQUE INDEX programs_organisation_name_unique ON programs (organisation_id, name)'
    )
  }

  async down() {
    this.schema.raw('DROP INDEX IF EXISTS programs_organisation_name_unique')
    this.schema.raw('CREATE UNIQUE INDEX programs_name_unique ON programs (name)')
    // The column stays: SQLite cannot drop a foreign-key column in place, and
    // migrations here are forward-only.
  }
}
