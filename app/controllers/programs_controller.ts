import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import Invitation from '#models/invitation'
import Membership from '#models/membership'
import Organisation from '#models/organisation'
import Program from '#models/program'
import SwimYear from '#models/swim_year'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import { permissions } from '#start/permissions'
import ProgramAuthoringService from '#services/program_authoring_service'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'
import StageInstructorService from '#services/stage_instructor_service'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import type { LevelClassRow } from '#services/curriculum_outline_service'
import InvitationTransformer from '#transformers/invitation_transformer'
import MembershipTransformer from '#transformers/membership_transformer'
import ProgramTransformer from '#transformers/program_transformer'
import SwimYearTransformer from '#transformers/swim_year_transformer'
import SwimmingClassTransformer from '#transformers/swimming_class_transformer'
import { storeProgramValidator, updateProgramValidator } from '#validators/program'
import { curriculumOptions } from '#services/curriculum_options'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

export default class ProgramsController {
  @inject()
  async index({ auth, inertia, request }: HttpContext, outline: CurriculumOutlineService) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    // Draft programs are hidden until active: only members with program.manage
    // see them (to prepare them for publishing).
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .preload('roles')
      .first()
    const access = membership ? await permissions.createAccessFor(membership) : undefined
    const canManage = access?.allows('program.manage') ?? false
    const canViewClasses = access?.allows('class.view') ?? false
    // Only staffing managers pick instructors; others never receive the member list.
    const canStaff = canManage || (access?.allows('class.manage') ?? false)
    // Instructors see only the class instances of stages they staff (any role).
    const instructorMembershipId = membership?.roles.some(
      (role) => role.name === RoleName.TEACHER || role.name === RoleName.ASSISTANT_COACH
    )
      ? membership.id
      : null

    const programs = await Program.query()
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
      .orderBy('name')

    // The term picker: terms of ongoing and upcoming swim years. Default to the
    // term running today, else the next one to start.
    const today = DateTime.now().toISODate()!
    const termYears = await SwimYear.query()
      .where('schoolId', schoolId)
      .where('endsOn', '>=', today)
      .preload('terms', (termsQuery) => termsQuery.orderBy('position'))
      .orderBy('startsOn')
    const terms = termYears
      .flatMap((swimYear) => swimYear.terms)
      .toSorted((a, b) => a.startsOn.toMillis() - b.startsOn.toMillis())
    const requestedTermId = Number(request.input('termId') ?? 0)
    const selectedTerm =
      terms.find((term) => term.id === requestedTermId) ??
      terms.find(
        (term) => term.startsOn.toISODate()! <= today && term.endsOn.toISODate()! >= today
      ) ??
      terms.find((term) => term.startsOn.toISODate()! > today) ??
      null

    const programIds = programs.map((program) => program.id)
    const classes =
      canViewClasses && programIds.length > 0 && selectedTerm
        ? await SwimmingClass.query()
            .where('schoolId', schoolId)
            .where('termId', selectedTerm.id)
            .whereNull('cancelledAt')
            .whereHas('level', (levelQuery) => levelQuery.whereIn('programId', programIds))
            .if(instructorMembershipId !== null, (query) =>
              query.whereExists((existsQuery) => {
                existsQuery
                  .from('stage_instructors')
                  .whereColumn(
                    'stage_instructors.level_stage_id',
                    'swimming_classes.level_stage_id'
                  )
                  .where('stage_instructors.school_id', schoolId)
                  .where('stage_instructors.membership_id', instructorMembershipId!)
              })
            )
            .preload('level', (levelQuery) => levelQuery.preload('program'))
            .preload('term', (termQuery) => termQuery.preload('swimYear'))
            .preload('levelStage')
            .preload('prerequisiteStage', (stageQuery) => stageQuery.preload('level'))
            .preload('classSkills', (skillsQuery) =>
              skillsQuery.preload('skillBankSkill').preload('levelStageSkill')
            )
            .preload('lessons', (lessonsQuery) => lessonsQuery.orderBy('date'))
            .orderBy('levelStageId')
            .orderBy('name')
        : []
    // Lessons per Level across every term (the Level's lesson cap is not per term).
    const levelLessonCounts = await new ClassLessonCapacityService().countByLevel(
      schoolId,
      programs.flatMap((program) => program.levels.map((level) => level.id))
    )
    // Every stage across the shown programs, so the stage instructor panel can
    // render current assignments even for stages with no classes yet.
    const stageInstructors = await new StageInstructorService().mapForSchool(
      schoolId,
      programs.flatMap((program) =>
        program.levels.flatMap((level) => level.stages.map((s) => s.id))
      )
    )

    // Teachers and head coaches feed the builder's instructor picker.
    const instructorMemberships = canStaff
      ? await Membership.query()
          .where('schoolId', schoolId)
          .whereHas('roles', (rolesQuery) => {
            rolesQuery.whereIn('name', [
              RoleName.TEACHER,
              RoleName.ASSISTANT_COACH,
              RoleName.HEAD_COACH,
            ])
          })
          .preload('user')
          .preload('roles')
          .orderBy('id')
      : []

    // Teachers who were invited but have not accepted yet are assignable too.
    const pendingInvitations = canStaff
      ? await Invitation.query()
          .where('schoolId', schoolId)
          .whereHas('role', (roleQuery) =>
            roleQuery.whereIn('name', [RoleName.TEACHER, RoleName.ASSISTANT_COACH])
          )
          .whereNull('acceptedAt')
          .orderBy('id')
      : []

    // Each Level stage lists its curriculum classes, keyed levelId → levelStageId.
    const levelClasses: Record<number, Record<number, LevelClassRow[]>> = {}
    for (const level of programs.flatMap((program) => program.levels)) {
      levelClasses[level.id] = Object.fromEntries(await outline.levelClasses(level))
    }

    // Which stages this user may schedule for: instructors only their LEAD
    // stages; everyone else gets null = no per-stage restriction.
    let leadStageIds: number[] | null = null
    if (instructorMembershipId !== null) {
      const leadRows = await StageInstructor.query()
        .where('schoolId', schoolId)
        .where('membershipId', instructorMembershipId)
        .where('role', ClassInstructorRole.LEAD)
        .select('levelStageId')
      leadStageIds = leadRows.map((row) => row.levelStageId)
    }

    return inertia.render('programs/index', {
      programs: ProgramTransformer.transform(programs, schoolId, stageInstructors),
      classes: SwimmingClassTransformer.transform(classes, levelLessonCounts, stageInstructors),
      instructorOptions: MembershipTransformer.transform(instructorMemberships),
      pendingInstructorOptions: InvitationTransformer.transform(pendingInvitations),
      termOptions: SwimYearTransformer.transform(termYears),
      selectedTermId: selectedTerm?.id ?? null,
      levelClasses,
      levelLessonCounts: Object.fromEntries(levelLessonCounts),
      leadStageIds,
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
          .preload('prerequisiteStage', (stageQuery) => stageQuery.preload('level'))
          .preload('classSkills', (skillsQuery) =>
            skillsQuery.preload('skillBankSkill').preload('levelStageSkill')
          )
          .preload('lessons', (lessonsQuery) => lessonsQuery.orderBy('date'))
          .orderBy('weekday')
          .orderBy('startTime')
      : []
    const levelLessonCounts = await new ClassLessonCapacityService().countByLevel(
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
