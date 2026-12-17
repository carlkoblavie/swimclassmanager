import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import SchoolSkillBankFamily from '#models/school_skill_bank_family'
import SkillBankSkill from '#models/skill_bank_skill'
import CurriculumSkillLinksService from '#services/curriculum_skill_links_service'
import { globalSkillOverrideSourceKey } from '#services/skill_bank_service'
import { familyKeyFromName } from '#services/skill_bank_family_service'

export type ReplacementSkillRow = {
  family: string
  concept?: string | null
  name: string
  passCriteria?: string | null
  description?: string | null
}

export type SkillBankReplaceSummary = {
  familiesUsed: number
  familiesHidden: number
  skillsRetired: number
  globalSkillsHidden: number
  skillsAdded: number
  skillsReused: number
  renamed: { from: string; to: string }[]
}

function normalized(value: string) {
  return value.trim().toLowerCase()
}

function blankToNull(value: string | null | undefined) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/** "Arm work - Front Crawl" → "Front Crawl"; used to tell repeated skill names apart. */
function conceptTail(concept: string | null) {
  if (!concept) {
    return null
  }
  const parts = concept.split(' - ')
  return parts[parts.length - 1].trim() || null
}

/**
 * Replaces an organisation's whole Skill Bank with a new list of skills, the
 * way an upload of the skill template would: the listed families become the
 * organisation's families, every current skill (its own and the global ones)
 * is removed from the bank and from its curricula and activity tags, and the
 * listed skills are added in order.
 *
 * Removed skills are deactivated, not deleted, so scheduled classes that
 * still reference them keep working.
 */
@inject()
export default class SkillBankReplaceService {
  constructor(protected links: CurriculumSkillLinksService) {}

  async replace(
    organisationId: number,
    rows: ReplacementSkillRow[]
  ): Promise<SkillBankReplaceSummary> {
    this.assertRows(rows)

    return db.transaction(async (trx) => {
      const summary: SkillBankReplaceSummary = {
        familiesUsed: 0,
        familiesHidden: 0,
        skillsRetired: 0,
        globalSkillsHidden: 0,
        skillsAdded: 0,
        skillsReused: 0,
        renamed: [],
      }

      const familyKeys = await this.replaceFamilies(trx, organisationId, rows, summary)
      await this.retireSkills(trx, organisationId, summary)
      await this.addSkills(trx, organisationId, rows, familyKeys, summary)

      return summary
    })
  }

  protected assertRows(rows: ReplacementSkillRow[]) {
    if (rows.length === 0) {
      throw new Error('No skills to upload.')
    }
    rows.forEach((row, index) => {
      if (!row.family?.trim() || !row.name?.trim()) {
        throw new Error(`Row ${index + 1} needs a family and a skill name.`)
      }
    })
  }

  /** Activates the listed families in listed order and hides every other one. */
  protected async replaceFamilies(
    trx: TransactionClientContract,
    organisationId: number,
    rows: ReplacementSkillRow[],
    summary: SkillBankReplaceSummary
  ): Promise<Map<string, string>> {
    const existing = await SchoolSkillBankFamily.query({ client: trx }).where(
      'organisationId',
      organisationId
    )
    const usedKeys = new Set(existing.map((family) => family.familyKey))
    const keyByName = new Map<string, string>()
    const keptIds = new Set<number>()

    for (const row of rows) {
      const displayName = row.family.trim()
      if (keyByName.has(normalized(displayName))) {
        continue
      }
      const position = keyByName.size + 1

      let family = existing.find(
        (candidate) => normalized(candidate.displayName) === normalized(displayName)
      )
      if (family) {
        family.merge({ displayName, position, isActive: true })
        await family.save()
      } else {
        const baseKey = familyKeyFromName(displayName)
        let familyKey = baseKey
        let suffix = 2
        while (usedKeys.has(familyKey)) {
          familyKey = `${baseKey}_${suffix}`
          suffix += 1
        }
        usedKeys.add(familyKey)
        family = await SchoolSkillBankFamily.create(
          { organisationId, familyKey, displayName, position, isActive: true },
          { client: trx }
        )
      }

      keptIds.add(family.id)
      keyByName.set(normalized(displayName), family.familyKey)
    }

    for (const family of existing) {
      if (!keptIds.has(family.id) && family.isActive) {
        family.isActive = false
        await family.save()
        summary.familiesHidden += 1
      }
    }

    summary.familiesUsed = keyByName.size
    return keyByName
  }

  /** Removes every skill the organisation can see from its bank, curricula and activity tags. */
  protected async retireSkills(
    trx: TransactionClientContract,
    organisationId: number,
    summary: SkillBankReplaceSummary
  ) {
    const ownSkills = await SkillBankSkill.query({ client: trx }).where(
      'organisationId',
      organisationId
    )
    for (const skill of ownSkills) {
      if (skill.isActive) {
        skill.isActive = false
        if (['pack', 'global'].includes(skill.sourceType)) {
          skill.sourceVersion = null
        }
        await skill.save()
        summary.skillsRetired += 1
      }
      await this.unlink(trx, organisationId, skill.id)
    }

    const overriddenKeys = new Set(ownSkills.map((skill) => skill.sourceKey).filter(Boolean))
    const ownNames = new Set(ownSkills.map((skill) => normalized(skill.name)))
    const globalSkills = await SkillBankSkill.query({ client: trx })
      .whereNull('organisationId')
      .where('isActive', true)
    for (const skill of globalSkills) {
      const overrideSourceKey = globalSkillOverrideSourceKey(skill.id)
      if (!overriddenKeys.has(overrideSourceKey)) {
        if (ownNames.has(normalized(skill.name))) {
          throw new Error(
            `"${skill.name}" is both a global skill and one of this organisation's skills; resolve it before replacing the bank.`
          )
        }
        await SkillBankSkill.create(
          {
            organisationId,
            sourceType: 'global',
            sourceKey: overrideSourceKey,
            sourceVersion: null,
            family: skill.family,
            name: skill.name,
            concept: skill.concept,
            description: skill.description,
            passCriteria: skill.passCriteria,
            position: skill.position,
            isActive: false,
            createdByUserId: null,
          },
          { client: trx }
        )
        ownNames.add(normalized(skill.name))
        summary.globalSkillsHidden += 1
      }
      await this.unlink(trx, organisationId, skill.id)
    }
  }

  protected async unlink(trx: TransactionClientContract, organisationId: number, skillId: number) {
    await this.links.remove(organisationId, skillId, trx)
    await trx
      .from('school_activity_skill_bank_skills')
      .whereIn(
        'school_activity_id',
        trx.from('school_activities').where('organisation_id', organisationId).select('id')
      )
      .where('skill_bank_skill_id', skillId)
      .delete()
  }

  /**
   * Adds the rows in order. A name repeated in the list gets its concept added
   * ("Exit (Front Crawl)"); a name a retired skill already uses brings that
   * skill back with the new details, since names are unique per organisation.
   */
  protected async addSkills(
    trx: TransactionClientContract,
    organisationId: number,
    rows: ReplacementSkillRow[],
    familyKeys: Map<string, string>,
    summary: SkillBankReplaceSummary
  ) {
    const retired = await SkillBankSkill.query({ client: trx }).where(
      'organisationId',
      organisationId
    )
    const retiredByName = new Map(retired.map((skill) => [normalized(skill.name), skill]))
    const takenNames = new Set<string>()
    const positions = new Map<string, number>()

    for (const row of rows) {
      const family = familyKeys.get(normalized(row.family))!
      const concept = blankToNull(row.concept)
      let name = row.name.trim()
      if (takenNames.has(normalized(name))) {
        const tail = conceptTail(concept)
        const base = tail ? `${name} (${tail})` : name
        let candidate = base
        let suffix = 2
        while (takenNames.has(normalized(candidate))) {
          candidate = `${base} ${suffix}`
          suffix += 1
        }
        summary.renamed.push({ from: name, to: candidate })
        name = candidate
      }
      takenNames.add(normalized(name))

      const position = (positions.get(family) ?? 0) + 1
      positions.set(family, position)
      const details = {
        family,
        name,
        concept,
        description: blankToNull(row.description),
        passCriteria: blankToNull(row.passCriteria),
        position,
        isActive: true,
      }

      const existing = retiredByName.get(normalized(name))
      if (existing && existing.sourceType !== 'global') {
        existing.merge({ ...details, sourceVersion: null })
        await existing.save()
        summary.skillsReused += 1
        continue
      }
      if (existing) {
        throw new Error(
          `"${name}" is the name of a hidden global skill in this organisation; rename the row.`
        )
      }

      await SkillBankSkill.create(
        {
          organisationId,
          sourceType: 'school',
          sourceKey: null,
          sourceVersion: null,
          createdByUserId: null,
          ...details,
        },
        { client: trx }
      )
      summary.skillsAdded += 1
    }
  }
}
