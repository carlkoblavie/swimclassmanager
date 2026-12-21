import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Phase 3: a class is the "what" and no longer belongs to one cycle; its lessons carry the
 * cycle (1795800000022). Drops the (school, term, Level, curriculum class) instance key so the
 * per-cycle copies of a class can be folded into one by `node ace classes:consolidate`, and
 * indexes the new lookup (school, Level, curriculum class).
 *
 * The lookup is not unique yet: existing databases hold one class per cycle until
 * classes:consolidate runs. Index-only changes, so no table rebuild.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw(`DROP INDEX IF EXISTS swimming_classes_instance_unique`)
    this.schema.raw(
      `CREATE INDEX swimming_classes_class_lookup_index ON swimming_classes (school_id, level_id, curriculum_class_id)`
    )
  }

  async down() {
    this.schema.raw(`DROP INDEX IF EXISTS swimming_classes_class_lookup_index`)
    this.schema.raw(
      `CREATE UNIQUE INDEX swimming_classes_instance_unique ON swimming_classes (school_id, term_id, level_id, curriculum_class_id) WHERE cancelled_at IS NULL`
    )
  }
}
