import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import Membership from '#models/membership'
import Organisation from '#models/organisation'
import Program from '#models/program'
import SwimYear from '#models/swim_year'
import SwimmingClass from '#models/swimming_class'
import { permissions } from '#start/permissions'
import ProgramAuthoringService from '#services/program_authoring_service'
import ProgramTreeService from '#services/program_tree_service'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'
import StageInstructorService from '#services/stage_instructor_service'
import ProgramTransformer from '#transformers/program_transformer'
import SwimYearTransformer from '#transformers/swim_year_transformer'
import SwimmingClassTransformer from '#transformers/swimming_class_transformer'
import { storeProgramValidator, updateProgramValidator } from '#validators/program'
import { curriculumOptions } from '#services/curriculum_options'

export default class ProgramsController {
  @inject()
  async index({ auth, inertia, request }: HttpContext, programTree: ProgramTreeService) {
    const user = auth.getUserOrFail()
    const requestedTermId = Number(request.input('termId') ?? 0) || null

    // Draft programs are hidden until active: only members with program.manage
    // see them (to prepare them for publishing). The landing pane lists programs
    // only: no classes, lessons or member lists are sent.
    const { canManage } = await programTree.accessFor(user, user.activeSchoolId!)
    const programs = await Program.query()
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .if(!canManage, (query) => query.withScopes((scopes) => scopes.active()))
      .withCount('levels')
      .orderBy('name')

    return inertia.render('programs/index', {
      ...(await programTree.shellProps(user, requestedTermId, {})),
      programs: ProgramTransformer.transform(programs, user.activeSchoolId!).useVariant('forCard'),
    })
  }

  async create({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()

    return inertia.render('programs/create', {
      curriculumOptions: await curriculumOptions(user.activeOrganisationId!),
    })
  }

  async show({ params, auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .first()
    const access = membership ? await permissions.createAccessFor(membership) : undefined
    const canManage = access?.allows('program.manage') ?? false
    const canViewClasses = access?.allows('class.view') ?? false

    // Draft programs stay hidden from members without program.manage.
    const program = await Program.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .if(!canManage, (query) => query.withScopes((scopes) => scopes.active()))
      .preload('levels', (levelsQuery) =>
        levelsQuery
          .preload('curriculum', (query) => query.preload('stages'))
          .preload('schoolLevelSettings', (settingsQuery) =>
            settingsQuery.where('schoolId', schoolId)
          )
          .preload('stages', (stagesQuery) =>
            stagesQuery
              .preload('skills', (skillsQuery) => skillsQuery.preload('activities'))
              .orderBy('position')
          )
          .orderBy('id')
      )
      .firstOrFail()

    const classes = canViewClasses
      ? await SwimmingClass.query()
          .where('schoolId', schoolId)
          .whereHas('level', (levelQuery) => levelQuery.where('programId', program.id))
          .preload('level', (levelQuery) => levelQuery.preload('program'))
          .preload('term', (termQuery) => termQuery.preload('swimYear'))
          .preload('levelStage')
          .withScopes((scopes) => scopes.withCurriculumContent())
          .preload('lessons', (lessonsQuery) => lessonsQuery.orderBy('date'))
          .orderBy('weekday')
          .orderBy('startTime')
      : []
    const levelLessonCounts = await new ClassLessonCapacityService().countByLevelAndTerm(
      schoolId,
      classes.map((swimmingClass) => swimmingClass.levelId)
    )
    const stageInstructors = await new StageInstructorService().mapForSchool(
      schoolId,
      program.levels.flatMap((level) => level.stages.map((stage) => stage.id))
    )

    const termYears = await SwimYear.query()
      .where('schoolId', schoolId)
      .where('endsOn', '>=', DateTime.now().toISODate()!)
      .preload('terms', (termsQuery) => termsQuery.orderBy('position'))
      .orderBy('startsOn')

    return inertia.render('programs/show', {
      program: ProgramTransformer.transform(program, schoolId, stageInstructors),
      classes: SwimmingClassTransformer.transform(classes, levelLessonCounts, stageInstructors),
      termOptions: SwimYearTransformer.transform(termYears),
      curriculumOptions: canManage ? await curriculumOptions(user.activeOrganisationId!) : [],
    })
  }

  @inject()
  async store(
    { auth, request, response, session }: HttpContext,
    authoring: ProgramAuthoringService
  ) {
    const user = auth.getUserOrFail()
    const organisation = await Organisation.findOrFail(user.activeOrganisationId!)
    const payload = await request.validateUsing(storeProgramValidator, {
      meta: { organisationId: user.activeOrganisationId! },
    })
    const program = await authoring.create(payload, organisation.name, user.activeOrganisationId!)

    // Programs are drafts until activated; publishing creates and activates in one step.
    if (request.input('intent') === 'publish') {
      await program.activate()
      session.flash('success', 'Program published.')
    } else {
      session.flash('success', 'Program created.')
    }

    return response.redirect().toRoute('programs.index')
  }

  async edit({ params, auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    const program = await Program.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .preload('levels', (levelsQuery) =>
        levelsQuery
          .preload('stages', (stagesQuery) => stagesQuery.orderBy('position'))
          .orderBy('id')
      )
      .firstOrFail()

    return inertia.render('programs/edit', {
      program: ProgramTransformer.transform(program, schoolId).useVariant('forEdit'),
      curriculumOptions: await curriculumOptions(
        user.activeOrganisationId!,
        program.levels.flatMap((level) => (level.curriculumId ? [level.curriculumId] : []))
      ),
    })
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    authoring: ProgramAuthoringService
  ) {
    const user = auth.getUserOrFail()
    const program = await Program.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .firstOrFail()

    if (request.input('intent') === 'activate') {
      await program.activate()
      session.flash('success', 'Program activated.')
      return response.redirect().toRoute('programs.index')
    }

    const payload = await request.validateUsing(updateProgramValidator, {
      meta: { programId: program.id, organisationId: program.organisationId },
    })
    await authoring.update(program, payload)

    session.flash('success', 'Program updated.')
    if (request.input('redirectTo') === 'back') {
      return response.redirect().back()
    }
    return response.redirect().toRoute('programs.index')
  }

  @inject()
  async destroy(
    { auth, params, request, response, session }: HttpContext,
    authoring: ProgramAuthoringService
  ) {
    const program = await Program.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(auth.getUserOrFail().activeOrganisationId!))
      .firstOrFail()

    // Destructive: deletes the program's levels, stages, classes, and
    // lessons. The client must echo the program name to confirm.
    const confirmName = String(request.input('confirmName') ?? '').trim()
    if (confirmName !== program.name) {
      session.flash('error', 'Type the program name exactly to confirm deletion.')
      return response.redirect().toRoute('programs.index')
    }

    await authoring.destroy(program)

    session.flash('success', `Program ${program.name} and everything under it removed.`)
    return response.redirect().toRoute('programs.index')
  }
}
