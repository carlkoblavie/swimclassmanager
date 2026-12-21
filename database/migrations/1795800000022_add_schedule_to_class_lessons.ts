import { BaseSchema } from '@adonisjs/lucid/schema'

/** Copies each lesson's cycle, start time and place from its scheduled class (see below). */
export const BACKFILL_LESSON_SCHEDULE = `
  UPDATE class_lessons
  SET term_id = COALESCE(
    (
      SELECT terms.id
      FROM terms
      JOIN swim_years ON swim_years.id = terms.swim_year_id
      JOIN swimming_classes ON swimming_classes.id = class_lessons.swimming_class_id
      WHERE swim_years.school_id = swimming_classes.school_id
        AND date(class_lessons.date) BETWEEN date(terms.starts_on) AND date(terms.ends_on)
      ORDER BY terms.starts_on, terms.id
      LIMIT 1
    ),
    (
      SELECT swimming_classes.term_id
      FROM swimming_classes
      WHERE swimming_classes.id = class_lessons.swimming_class_id
    )
  ),
  start_time = COALESCE(
    class_lessons.start_time,
    (
      SELECT swimming_classes.start_time
      FROM swimming_classes
      WHERE swimming_classes.id = class_lessons.swimming_class_id
    )
  ),
  location = (
    SELECT swimming_classes.location
    FROM swimming_classes
    WHERE swimming_classes.id = class_lessons.swimming_class_id
  )
`

/**
 * Phase 3: a lesson is the "when". Each lesson stores its own cycle (term), place and coach
 * (it already has its date and start time), so a class no longer has to carry them.
 *
 * Backfill, from the lesson's scheduled class:
 * - term_id: the school's term whose dates contain the lesson date, else the class's term;
 * - start_time: kept when the lesson has one, else the class's start time;
 * - location: the class's location.
 * coach_membership_id starts empty: coaches were assigned per stage, and a lesson without its
 * own coach keeps showing its stage's lead instructor.
 *
 * Columns are added with native ALTER TABLE: SQLite rebuilds a table for knex's alterTable, and
 * dropping the old class_lessons would cascade into enrollment_lessons, lesson_attendances and
 * lesson_activities.
 */
export default class extends BaseSchema {
  protected tableName = 'class_lessons'

  async up() {
    this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD COLUMN term_id INTEGER NULL REFERENCES terms(id) ON DELETE RESTRICT`
    )
    this.schema.raw(`ALTER TABLE ${this.tableName} ADD COLUMN location VARCHAR(255) NULL`)
    this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD COLUMN coach_membership_id INTEGER NULL REFERENCES memberships(id) ON DELETE SET NULL`
    )
    this.schema.raw(`CREATE INDEX class_lessons_term_index ON ${this.tableName} (term_id)`)

    this.defer(async (db) => {
      await db.rawQuery(BACKFILL_LESSON_SCHEDULE)
    })
  }

  async down() {
    this.schema.raw(`DROP INDEX IF EXISTS class_lessons_term_index`)
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN coach_membership_id`)
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN location`)
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN term_id`)
  }
}
