import { BaseSchema } from '@adonisjs/lucid/schema'

/** The skills a curriculum stage should cover ("skills to cover"), in order. */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('curriculum_stage_skills', (table) => {
      table.increments('id')
      table
        .integer('curriculum_stage_id')
        .unsigned()
        .notNullable()
        .references('curriculum_stages.id')
        .onDelete('CASCADE')
      table
        .integer('skill_bank_skill_id')
        .unsigned()
        .notNullable()
        .references('skill_bank_skills.id')
        .onDelete('RESTRICT')
      table.integer('position').notNullable()

      table.unique(['curriculum_stage_id', 'skill_bank_skill_id'], {
        indexName: 'curriculum_stage_skills_pair_unique',
      })

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable('curriculum_stage_skills')
  }
}
