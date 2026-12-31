import { DateTime } from 'luxon'
import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { LearnerSchema } from '#database/schema'
import Signup from '#models/signup'
import Enrollment from '#models/enrollment'

export default class Learner extends LearnerSchema {
  @belongsTo(() => Signup)
  declare signup: BelongsTo<typeof Signup>

  @hasMany(() => Enrollment)
  declare enrollments: HasMany<typeof Enrollment>

  /**
   * Age in whole years, or null when the date of birth is a placeholder: uploads without a
   * real date use 1 Jan 1900, so any date in 1900 or earlier means "not known yet".
   */
  get age(): number | null {
    if (this.dateOfBirth.year <= 1900) {
      return null
    }
    return Math.floor(DateTime.now().diff(this.dateOfBirth, 'years').years)
  }
}
