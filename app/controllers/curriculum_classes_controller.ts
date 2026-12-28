import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import CurriculumClass, { CLASS_NAME_TAKEN } from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumPrerequisiteService from '#services/curriculum_prerequisite_service'
import SkillBankService from '#services/skill_bank_service'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import { inject } from '@adonisjs/core'
import { byName } from '#services/natural_sort'
import CurriculumClassViewService from '#services/curriculum_class_view_service'
import ClassLessonLimitService from '#services/class_lesson_limit_service'
import {
  storeCurriculumClassValidator,
  updateCurriculumClassValidator,
} from '#validators/curriculum'

/** Library classes are shared by every curriculum of the organisation. */
export default class CurriculumClassesController {
  @inject()
  async index({ auth, inertia }: HttpContext, outline: CurriculumOutlineService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const library = await CurriculumClass.query()
      .where('organisationId', organisationId)
      .withCount('skills')
      .withCount('goals')
    library.sort((a, b) => byName(a.name, b.name))
    const usage = await outline.usageByClass(organisationId)

    return inertia.render('curriculum/library', {
      tree: await outline.treeFor(organisationId),
      classes: library.map((entry) => ({
        id: entry.id,
        name: entry.name,
        durationMinutes: entry.durationMinutes,
        lessonsCount: entry.lessonsCount,
        skillCount: Number(entry.$extras.skills_count ?? 0),
        goalCount: Number(entry.$extras.goals_count ?? 0),
        usedIn: usage.get(entry.id) ?? [],
      })),
    })
  }

  @inject()
  async show({ auth, params, inertia }: HttpContext, classView: CurriculumClassViewService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    return inertia.render('curriculum/class', {
      ...(await classView.propsFor(curriculumClass, organisationId, null)),
      curriculum: null,
      stage: null,
      placement: null,
      previous: null,
      next: null,
    })
  }

  /** Creates a library class that isn't placed anywhere yet. */
  async store({ auth, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeCurriculumClassValidator)

    if (await CurriculumClass.nameTaken(organisationId, payload.name)) {
      session.flash('error', CLASS_NAME_TAKEN)
      return response.redirect().back()
    }

    await CurriculumClass.create({
      organisationId,
      name: payload.name,
      durationMinutes: payload.durationMinutes,
      lessonsCount: payload.lessonsCount,
    })
    session.flash('success', 'Class created.')
    return response.redirect().back()
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    skillBank: SkillBankService,
    prerequisites: CurriculumPrerequisiteService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateCurriculumClassValidator)
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    if (
      payload.name !== undefined &&
      (await CurriculumClass.nameTaken(organisationId, payload.name, {
        exceptId: curriculumClass.id,
      }))
    ) {
      session.flash('error', CLASS_NAME_TAKEN)
      return response.redirect().back()
    }

    if (payload.name !== undefined) {
      curriculumClass.name = payload.name
    }
    if (payload.durationMinutes !== undefined) {
      curriculumClass.durationMinutes = payload.durationMinutes
    }
    if (payload.mainObjective !== undefined) {
      curriculumClass.mainObjective = payload.mainObjective || null
    }
    const lessonsChanged =
      payload.lessonsCount !== undefined && payload.lessonsCount !== curriculumClass.lessonsCount
    if (payload.lessonsCount !== undefined) {
      curriculumClass.lessonsCount = payload.lessonsCount
    }
    if (lessonsChanged) {
      await curriculumClass.save()
      await new ClassLessonLimitService().syncForCurriculumClass(curriculumClass)
    }

    if (!payload.replaceDetails) {
      await curriculumClass.save()
      session.flash('success', 'Class saved.')
      return response.redirect().back()
    }

    // The edit drawer: goals, skills and pre-requisites are replaced by the sets it sends.
    const goals = payload.goals ?? []
    const skillIds = payload.skillBankSkillIds ?? []
    const prerequisiteIds = payload.prerequisiteClassIds ?? []
    await curriculumClass.load('goals', (query) => query.orderBy('position'))
    await curriculumClass.load('skills')
    await curriculumClass.load('prerequisites')
    const linkedSkillIds = new Set(curriculumClass.skills.map((skill) => skill.id))
    const linkedPrerequisiteIds = new Set(curriculumClass.prerequisites.map((entry) => entry.id))

    // Skills come from the Skill Bank (or are already linked); pre-requisites are this
    // organisation's other classes and may not loop back to this one.
    const addedSkillIds = skillIds.filter((id) => !linkedSkillIds.has(id))
    if (addedSkillIds.length > 0) {
      const bankSkills = await skillBank.forOrganisation(organisationId)
      const offered = new Set(bankSkills.map((skill) => skill.id))
      if (addedSkillIds.some((id) => !offered.has(id))) {
        return response.abort({ message: 'Skill not found' }, 404)
      }
    }
    const addedPrerequisiteIds = prerequisiteIds.filter((id) => !linkedPrerequisiteIds.has(id))
    if (addedPrerequisiteIds.length > 0) {
      const owned = await CurriculumClass.query()
        .where('organisationId', organisationId)
        .whereIn('id', addedPrerequisiteIds)
      if (owned.length !== addedPrerequisiteIds.length) {
        return response.abort({ message: 'Class not found' }, 404)
      }
      for (const id of addedPrerequisiteIds) {
        if (await prerequisites.wouldCreateCycle(curriculumClass.id, id)) {
          session.flash('error', 'That would make these classes depend on each other.')
          return response.redirect().back()
        }
      }
    }

    await db.transaction(async (trx) => {
      curriculumClass.useTransaction(trx)
      await curriculumClass.save()

      // Goals keep their rows in order: rewritten in place, extras added, the rest removed.
      for (const [index, text] of goals.entries()) {
        const existing = curriculumClass.goals[index]
        if (existing) {
          existing.useTransaction(trx)
          existing.merge({ text, position: index + 1 })
          await existing.save()
        } else {
          await CurriculumClassGoal.create(
            { curriculumClassId: curriculumClass.id, text, position: index + 1 },
            { client: trx }
          )
        }
      }
      for (const surplus of curriculumClass.goals.slice(goals.length)) {
        surplus.useTransaction(trx)
        await surplus.delete()
      }

      const keptSkillIds = new Set(skillIds)
      await CurriculumClassSkill.query({ client: trx })
        .where('curriculumClassId', curriculumClass.id)
        .whereNotIn('skillBankSkillId', [...keptSkillIds, 0])
        .delete()
      for (const skillBankSkillId of addedSkillIds) {
        await CurriculumClassSkill.create(
          { curriculumClassId: curriculumClass.id, skillBankSkillId },
          { client: trx }
        )
      }

      await CurriculumClassPrerequisite.query({ client: trx })
        .where('curriculumClassId', curriculumClass.id)
        .whereNotIn('prerequisiteClassId', [...prerequisiteIds, 0])
        .delete()
      for (const prerequisiteClassId of addedPrerequisiteIds) {
        await CurriculumClassPrerequisite.create(
          { curriculumClassId: curriculumClass.id, prerequisiteClassId },
          { client: trx }
        )
      }
    })

    session.flash('success', 'Class saved.')
    return response.redirect().back()
  }

  @inject()
  async destroy(
    { auth, params, response, session }: HttpContext,
    outline: CurriculumOutlineService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const curriculumClass = await CurriculumClass.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    const block = await outline.deletionBlock(curriculumClass.id)
    if (block) {
      session.flash('error', block)
      return response.redirect().back()
    }

    await curriculumClass.delete()

    session.flash('success', 'Class deleted.')
    return response.redirect().toRoute('curriculum_classes.index')
  }
}
