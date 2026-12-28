import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * How many lessons a curriculum class runs per cycle: the cap on the lessons Programs generates
 * for its classes. Each class starts from the cap its live classes already had (the largest, if
 * schools differ), which every live class then takes. Classes not in any program yet stay
 * without one until it is set in Curriculum.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('curriculum_classes', (table) => {
      table.integer('lessons_count').unsigned().nullable()
    })
    this.defer(async (db) => {
      await db.rawQuery(`
        UPDATE curriculum_classes SET lessons_count = (
          SELECT MAX(max_lessons) FROM swimming_classes
          WHERE swimming_classes.curriculum_class_id = curriculum_classes.id
            AND swimming_classes.cancelled_at IS NULL
            AND swimming_classes.max_lessons < 9999
        )
      `)
      await db.rawQuery(`
        UPDATE swimming_classes SET max_lessons = (
          SELECT lessons_count FROM curriculum_classes
          WHERE curriculum_classes.id = swimming_classes.curriculum_class_id
        )
        WHERE cancelled_at IS NULL AND EXISTS (
          SELECT 1 FROM curriculum_classes
          WHERE curriculum_classes.id = swimming_classes.curriculum_class_id
            AND curriculum_classes.lessons_count IS NOT NULL
        )
      `)
    })
  }

  async down() {
    this.schema.alterTable('curriculum_classes', (table) => {
      table.dropColumn('lessons_count')
    })
  }
}
