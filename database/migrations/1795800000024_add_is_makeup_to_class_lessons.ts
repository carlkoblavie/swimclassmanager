import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Phase 4: a make-up lesson is an ordinary lesson flagged so it is recognisable, for children who
 * bought a plan mid-cycle. It counts against the child's plan like any lesson, but not against the
 * class's or the Level's lessons per cycle (the regular schedule).
 *
 * Native ALTER TABLE: knex's alterTable rebuilds class_lessons on SQLite, which would cascade into
 * enrollment_lessons, lesson_attendances and lesson_activities.
 */
export default class extends BaseSchema {
  protected tableName = 'class_lessons'

  async up() {
    this.schema.raw(`ALTER TABLE ${this.tableName} ADD COLUMN is_makeup BOOLEAN NOT NULL DEFAULT 0`)
  }

  async down() {
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN is_makeup`)
  }
}
