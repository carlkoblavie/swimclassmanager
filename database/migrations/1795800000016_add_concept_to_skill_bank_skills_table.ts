import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Bank skills get an optional concept: the main/sub area a skill belongs to
 * within its family, e.g. "Leg work - Front Crawl".
 */
export default class extends BaseSchema {
  protected tableName = 'skill_bank_skills'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('concept', 120).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('concept')
    })
  }
}
