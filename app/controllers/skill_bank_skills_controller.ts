import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import SkillBankSkill from '#models/skill_bank_skill'
import BankPackService from '#services/bank_pack_service'
import CurriculumSkillLinksService from '#services/curriculum_skill_links_service'
import SkillBankFamilyService from '#services/skill_bank_family_service'
import SkillBankService, { globalSkillOverrideSourceKey } from '#services/skill_bank_service'
import { storeSkillBankSkillValidator, updateSkillBankSkillValidator } from '#validators/bank'

async function organisationActivityIds(organisationId: number): Promise<number[]> {
  const rows = await db
    .from('school_activities')
    .where('organisation_id', organisationId)
    .select('id')
  return rows.map((row) => Number(row.id))
}

/** Moves the organisation's activity tags and curriculum skill links onto another skill. */
async function moveSkillLinks(
  links: CurriculumSkillLinksService,
  organisationId: number,
  fromSkillId: number,
  toSkillId: number
) {
  await moveActivitySkillTags(organisationId, fromSkillId, toSkillId)
  await links.repoint(organisationId, fromSkillId, toSkillId)
}

/** Removes a skill's activity tags and curriculum skill links within the organisation. */
async function removeSkillLinks(
  links: CurriculumSkillLinksService,
  organisationId: number,
  skillId: number
) {
  await removeActivitySkillTags(organisationId, skillId)
  await links.remove(organisationId, skillId)
}

async function moveActivitySkillTags(
  organisationId: number,
  fromSkillId: number,
  toSkillId: number
) {
  const activityIds = await organisationActivityIds(organisationId)
  if (activityIds.length === 0) {
    return
  }

  const duplicateRows = await db
    .from('school_activity_skill_bank_skills')
    .whereIn('school_activity_id', activityIds)
    .where('skill_bank_skill_id', toSkillId)
    .select('school_activity_id')
  const duplicateActivityIds = new Set(duplicateRows.map((row) => Number(row.school_activity_id)))
  if (duplicateActivityIds.size > 0) {
    await db
      .from('school_activity_skill_bank_skills')
      .whereIn('school_activity_id', [...duplicateActivityIds])
      .where('skill_bank_skill_id', fromSkillId)
      .delete()
  }

  const activityIdsToMove = activityIds.filter(
    (activityId) => !duplicateActivityIds.has(activityId)
  )
  if (activityIdsToMove.length === 0) {
    return
  }

  await db
    .from('school_activity_skill_bank_skills')
    .whereIn('school_activity_id', activityIdsToMove)
    .where('skill_bank_skill_id', fromSkillId)
    .update({ skill_bank_skill_id: toSkillId })
}

async function removeActivitySkillTags(organisationId: number, skillId: number) {
  const activityIds = await organisationActivityIds(organisationId)
  if (activityIds.length === 0) {
    return
  }

  await db
    .from('school_activity_skill_bank_skills')
    .whereIn('school_activity_id', activityIds)
    .where('skill_bank_skill_id', skillId)
    .delete()
}

/**
 * The organisation's skill whose normalised name matches `name`, if any.
 * `(organisation_id, name)` is unique, so creating or renaming onto it would fail.
 */
async function skillNamed(organisationId: number, name: string, exceptId?: number) {
  const query = SkillBankSkill.query()
    .where('organisationId', organisationId)
    .whereRaw('lower(trim(name)) = ?', [name.trim().toLowerCase()])
  if (exceptId !== undefined) {
    query.whereNot('id', exceptId)
  }
  return query.first()
}

const SKILL_USE_TABLES = [
  'curriculum_class_skills',
  'curriculum_stage_skills',
  'class_skills',
  'school_activity_skill_bank_skills',
]

/** The skills among `skillIds` that a curriculum class, stage, scheduled class or activity uses. */
async function skillsInUse(skillIds: number[]) {
  const used = new Set<number>()
  if (skillIds.length === 0) {
    return used
  }
  for (const table of SKILL_USE_TABLES) {
    const rows = await db
      .from(table)
      .whereIn('skill_bank_skill_id', skillIds)
      .distinct('skill_bank_skill_id')
    for (const row of rows) {
      used.add(Number(row.skill_bank_skill_id))
    }
  }
  return used
}

/**
 * A school's own skill that nothing uses is deleted when removed. Other
 * skills are archived instead: bank syncs would recreate them, or classes use them.
 */
function deletesOnRemove(skill: SkillBankSkill, inUse: Set<number>) {
  return skill.sourceType === 'school' && !inUse.has(skill.id)
}

function duplicateSkillMessage(existing: SkillBankSkill) {
  if (!existing.isActive) {
    return `"${existing.name}" is archived. Unarchive it to use this name again.`
  }
  return `A skill called "${existing.name}" is already in the bank.`
}

export default class SkillBankSkillsController {
  @inject()
  async index(
    { auth, inertia }: HttpContext,
    bank: SkillBankService,
    families: SkillBankFamilyService,
    packs: BankPackService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    await packs.syncEnabledPacks(organisationId)
    const [allSkills, organisationFamilies] = await Promise.all([
      bank.forOrganisation(organisationId),
      families.forOrganisation(organisationId),
    ])
    const activeFamilyKeys = new Set(organisationFamilies.map((family) => family.familyKey))
    const skills = allSkills.filter((skill) => activeFamilyKeys.has(skill.family))
    const skillIds = skills.map((skill) => skill.id)
    const linkedActivityRows =
      skillIds.length > 0
        ? await db
            .from('school_activity_skill_bank_skills')
            .join(
              'school_activities',
              'school_activities.id',
              'school_activity_skill_bank_skills.school_activity_id'
            )
            .whereIn('skill_bank_skill_id', skillIds)
            .where('school_activities.organisation_id', organisationId)
            .where('school_activities.is_active', true)
            .select('skill_bank_skill_id')
        : []
    const linkedActivityCountsByFamily = new Map<string, number>()
    const familyBySkillId = new Map(skills.map((skill) => [skill.id, skill.family]))
    for (const row of linkedActivityRows) {
      const familyKey = familyBySkillId.get(Number(row.skill_bank_skill_id))
      if (!familyKey) {
        continue
      }
      linkedActivityCountsByFamily.set(
        familyKey,
        (linkedActivityCountsByFamily.get(familyKey) ?? 0) + 1
      )
    }

    const inUse = await skillsInUse(skillIds)
    const archivedSkills = await SkillBankSkill.query()
      .where('organisationId', organisationId)
      .where('isActive', false)
      .whereIn('family', [...activeFamilyKeys])
      .orderBy('name')

    return inertia.render('banks/skills', {
      archivedSkills: archivedSkills.map((skill) => ({
        id: skill.id,
        familyKey: skill.family,
        name: skill.name,
      })),
      families: organisationFamilies.map((family) => ({
        id: family.id,
        familyKey: family.familyKey,
        displayName: family.displayName,
        position: family.position,
        linkedActivityCount: linkedActivityCountsByFamily.get(family.familyKey) ?? 0,
      })),
      skills: skills.map((skill) => ({
        id: skill.id,
        organisationId: skill.organisationId,
        sourceType: skill.sourceType,
        sourceKey: skill.sourceKey,
        familyKey: skill.family,
        name: skill.name,
        concept: skill.concept,
        description: skill.description,
        passCriteria: skill.passCriteria,
        position: skill.position,
        editable:
          skill.organisationId === null ||
          (skill.organisationId === organisationId &&
            ['school', 'pack', 'global', 'legacy'].includes(skill.sourceType)),
        deletesOnRemove: deletesOnRemove(skill, inUse),
      })),
    })
  }

  @inject()
  async store(
    { auth, request, response, session }: HttpContext,
    bank: SkillBankService,
    families: SkillBankFamilyService
  ) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(storeSkillBankSkillValidator)
    const organisationId = user.activeOrganisationId!
    const family = (await families.forOrganisation(organisationId)).find(
      (candidate) => candidate.familyKey === payload.familyKey
    )
    if (!family) {
      session.flash('error', 'Choose a skill family from this organisation.')
      return response.redirect().back()
    }

    const duplicate = await skillNamed(organisationId, payload.name)
    if (duplicate) {
      session.flashAll()
      session.flash('error', duplicateSkillMessage(duplicate))
      return response.redirect().back()
    }

    await SkillBankSkill.create({
      organisationId,
      sourceType: 'school',
      sourceKey: null,
      family: payload.familyKey,
      name: payload.name,
      concept: payload.concept ?? null,
      description: payload.description ?? null,
      passCriteria: payload.passCriteria ?? null,
      position: await bank.nextOrganisationPosition(organisationId, payload.familyKey),
      isActive: true,
      createdByUserId: user.id,
    })

    session.flash('success', 'Skill added to the bank.')
    return response.redirect().toRoute('skill_bank.index')
  }

  @inject()
  async update(
    { auth, request, response, params, session }: HttpContext,
    families: SkillBankFamilyService,
    bank: SkillBankService,
    links: CurriculumSkillLinksService
  ) {
    const user = auth.getUserOrFail()
    const organisationId = user.activeOrganisationId!
    const payload = await request.validateUsing(updateSkillBankSkillValidator)
    const skill = await SkillBankSkill.query()
      .where('id', params.id)
      .where((query) => query.where('organisationId', organisationId).orWhereNull('organisationId'))
      .firstOrFail()
    const family = (await families.forOrganisation(organisationId)).find(
      (candidate) => candidate.familyKey === payload.familyKey
    )
    if (!family) {
      session.flash('error', 'Choose a skill family from this organisation.')
      return response.redirect().back()
    }

    if (skill.organisationId === null) {
      const overrideSourceKey = globalSkillOverrideSourceKey(skill.id)
      const existingOverride = await SkillBankSkill.query()
        .where('organisationId', organisationId)
        .where('sourceType', 'global')
        .where('sourceKey', overrideSourceKey)
        .first()

      const duplicate = await skillNamed(organisationId, payload.name, existingOverride?.id)
      if (duplicate) {
        session.flashAll()
        session.flash('error', duplicateSkillMessage(duplicate))
        return response.redirect().back()
      }

      if (existingOverride) {
        existingOverride.merge({
          family: payload.familyKey,
          name: payload.name,
          concept: payload.concept ?? null,
          description: payload.description ?? null,
          passCriteria: payload.passCriteria ?? null,
          sourceVersion: null,
          isActive: true,
        })
        await existingOverride.save()
        await moveSkillLinks(links, organisationId, skill.id, existingOverride.id)
      } else {
        const override = await SkillBankSkill.create({
          organisationId,
          sourceType: 'global',
          sourceKey: overrideSourceKey,
          sourceVersion: null,
          family: payload.familyKey,
          name: payload.name,
          concept: payload.concept ?? null,
          description: payload.description ?? null,
          passCriteria: payload.passCriteria ?? null,
          position: await bank.nextOrganisationPosition(organisationId, payload.familyKey),
          isActive: true,
          createdByUserId: user.id,
        })
        await moveSkillLinks(links, organisationId, skill.id, override.id)
      }

      session.flash('success', 'Skill updated.')
      return response.redirect().toRoute('skill_bank.index')
    }

    const duplicate = await skillNamed(organisationId, payload.name, skill.id)
    if (duplicate) {
      session.flashAll()
      session.flash('error', duplicateSkillMessage(duplicate))
      return response.redirect().back()
    }

    skill.merge({
      family: payload.familyKey,
      name: payload.name,
      concept: payload.concept ?? null,
      description: payload.description ?? null,
      passCriteria: payload.passCriteria ?? null,
      sourceVersion: ['pack', 'global'].includes(skill.sourceType) ? null : skill.sourceVersion,
    })
    await skill.save()

    session.flash('success', 'Skill updated.')
    return response.redirect().toRoute('skill_bank.index')
  }

  @inject()
  async destroy(
    { auth, response, params, session }: HttpContext,
    links: CurriculumSkillLinksService
  ) {
    const user = auth.getUserOrFail()
    const organisationId = user.activeOrganisationId!
    const skill = await SkillBankSkill.query()
      .where('id', params.id)
      .where((query) => query.where('organisationId', organisationId).orWhereNull('organisationId'))
      .firstOrFail()

    if (skill.organisationId === null) {
      const overrideSourceKey = globalSkillOverrideSourceKey(skill.id)
      const existingOverride = await SkillBankSkill.query()
        .where('organisationId', organisationId)
        .where('sourceType', 'global')
        .where('sourceKey', overrideSourceKey)
        .first()

      if (existingOverride) {
        existingOverride.isActive = false
        existingOverride.sourceVersion = null
        await existingOverride.save()
        await removeSkillLinks(links, organisationId, existingOverride.id)
      } else {
        const duplicate = await skillNamed(organisationId, skill.name)
        if (duplicate) {
          session.flash(
            'error',
            `"${duplicate.name}" in this organisation's bank has the same name. Rename or remove it first.`
          )
          return response.redirect().back()
        }

        await SkillBankSkill.create({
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
          createdByUserId: user.id,
        })
      }
      await removeSkillLinks(links, organisationId, skill.id)

      session.flash('success', 'Skill archived.')
      return response.redirect().toRoute('skill_bank.index')
    }

    if (deletesOnRemove(skill, await skillsInUse([skill.id]))) {
      await skill.delete()
      session.flash('success', 'Skill removed from the organisation bank.')
      return response.redirect().toRoute('skill_bank.index')
    }

    skill.isActive = false
    if (['pack', 'global'].includes(skill.sourceType)) {
      skill.sourceVersion = null
    }
    await skill.save()
    await links.remove(organisationId, skill.id)

    session.flash('success', 'Skill archived.')
    return response.redirect().toRoute('skill_bank.index')
  }

  async unarchive({ auth, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const skill = await SkillBankSkill.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .where('isActive', false)
      .firstOrFail()

    skill.isActive = true
    await skill.save()

    session.flash('success', `"${skill.name}" is back in the bank.`)
    return response.redirect().toRoute('skill_bank.index')
  }
}
