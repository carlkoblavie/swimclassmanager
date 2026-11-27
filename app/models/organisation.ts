import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import Curriculum from '#models/curriculum'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { OrganisationSchema } from '#database/schema'
import User from '#models/user'
import School from '#models/school'
import SkillBankSkill from '#models/skill_bank_skill'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import SchoolSkillBankFamily from '#models/school_skill_bank_family'
import SchoolAgeGroup from '#models/school_age_group'

export default class Organisation extends OrganisationSchema {
  @belongsTo(() => User, { foreignKey: 'createdByUserId' })
  declare creator: BelongsTo<typeof User>

  @hasMany(() => School)
  declare schools: HasMany<typeof School>

  @hasMany(() => SkillBankSkill)
  declare skillBankSkills: HasMany<typeof SkillBankSkill>

  @hasMany(() => SchoolActivity)
  declare activities: HasMany<typeof SchoolActivity>

  @hasMany(() => SchoolActivityCategory)
  declare activityCategories: HasMany<typeof SchoolActivityCategory>

  @hasMany(() => Curriculum)
  declare curricula: HasMany<typeof Curriculum>

  @hasMany(() => SchoolSkillBankFamily)
  declare skillBankFamilies: HasMany<typeof SchoolSkillBankFamily>

  @hasMany(() => SchoolAgeGroup)
  declare ageGroups: HasMany<typeof SchoolAgeGroup>
}
