import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A Level may draw its stages from a curriculum: `curriculum_id` names it and
 * `stage_count` says how many of its stages (always from stage 1) the Level covers.
 */
export default class extends BaseSchema {
  async up() {
    // Raw DDL: knex rebuilds the table to add a foreign key on SQLite, which the
    // foreign keys pointing at `levels` forbid. A nullable column can be added in place.
    this.schema.raw(
      'ALTER TABLE levels ADD COLUMN curriculum_id integer REFERENCES curricula (id) ON DELETE RESTRICT'
    )
    this.schema.raw('ALTER TABLE levels ADD COLUMN stage_count integer')
    this.schema.raw('CREATE INDEX levels_curriculum_id_index ON levels (curriculum_id)')
  }

  async down() {
    this.schema.raw('DROP INDEX IF EXISTS levels_curriculum_id_index')
    // The columns stay: SQLite cannot drop a foreign-key column in place, and
    // migrations here are forward-only.
  }
}
