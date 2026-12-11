import { beforeCreate, beforeSave, belongsTo, hasMany, scope } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'
import { randomUUID } from 'node:crypto'
import { ProgramSchema } from '#database/schema'
import Level from '#models/level'
import Organisation from '#models/organisation'

export default class Program extends ProgramSchema {
  @beforeCreate()
  static assignPublicId(program: Program) {
    if (!program.publicId) {
      program.publicId = randomUUID()
    }
  }

  @belongsTo(() => Organisation)
  declare organisation: BelongsTo<typeof Organisation>

  /** The column is nullable in SQLite, so presence is enforced here. */
  @beforeSave()
  static requireOrganisation(program: Program) {
    if (program.organisationId === null || program.organisationId === undefined) {
      throw new Error('A program must belong to an organisation')
    }
  }

  @hasMany(() => Level)
  declare levels: HasMany<typeof Level>

  static active = scope((query) => {
    query.whereNotNull('activatedAt')
  })

  static forOrganisation = scope((query, organisationId: number) => {
    query.where('organisationId', organisationId)
  })

  get isActive(): boolean {
    // Fresh instances have `activatedAt` undefined, not null; both mean draft.
    return this.activatedAt != null
  }

  // One-way draft → active transition; activating an active program is a no-op.
  async activate(): Promise<void> {
    if (this.isActive) {
      return
    }

    this.activatedAt = DateTime.now()
    await this.save()
  }
}
