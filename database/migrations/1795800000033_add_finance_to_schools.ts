import { BaseSchema } from '@adonisjs/lucid/schema'
import { rolePermissions } from '#start/permissions'

/**
 * Finance: each school writes how parents pay (MoMo number, bank details) once, and it is
 * printed on every invoice. Administrators get the Finance page: re-sync role permissions.
 *
 * Native ALTER TABLE on purpose: knex's SQLite alterTable can rebuild the table, and a
 * rebuild of `schools` would cascade-delete everything that belongs to a school.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw('ALTER TABLE schools ADD COLUMN payment_instructions text NULL')
    this.defer(async (db) => {
      for (const [name, keys] of Object.entries(rolePermissions)) {
        await db
          .from('roles')
          .where('name', name)
          .update({ permissions: JSON.stringify(keys) })
      }
    })
  }

  async down() {
    this.schema.raw('ALTER TABLE schools DROP COLUMN payment_instructions')
  }
}
