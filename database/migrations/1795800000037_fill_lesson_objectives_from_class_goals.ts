import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Lessons created by scheduling had no objectives, and the lesson form could not save
 * without one. Fill each empty lesson with its class's curriculum goals, in order.
 *
 * Native UPDATE on purpose: no table rebuild, so no cascade to lesson activities.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw(`
      UPDATE class_lessons
      SET objectives = (
        SELECT group_concat(text, char(10)) FROM (
          SELECT g.text FROM curriculum_class_goals g
          JOIN swimming_classes sc ON sc.curriculum_class_id = g.curriculum_class_id
          WHERE sc.id = class_lessons.swimming_class_id
          ORDER BY g.position
        )
      )
      WHERE objectives IS NULL OR trim(objectives) = ''
    `)
  }

  async down() {}
}
