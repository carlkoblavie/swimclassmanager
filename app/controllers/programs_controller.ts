import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Organisation from '#models/organisation'
import Program from '#models/program'
import ClassPageService from '#services/class_page_service'
import ProgramAuthoringService from '#services/program_authoring_service'
import ProgramTreeService from '#services/program_tree_service'
import InvitationTransformer from '#transformers/invitation_transformer'
import LevelTransformer from '#transformers/level_transformer'
import MembershipTransformer from '#transformers/membership_transformer'
import ProgramTransformer from '#transformers/program_transformer'
import {
  programSelectionValidator,
  storeProgramValidator,
  updateProgramValidator,
} from '#validators/program'
import { curriculumOptions } from '#services/curriculum_options'

export default class ProgramsController {
  /**
   * The Programs page: the tree on the left and, on the right, the node picked in the query
   * string (`programId`, `levelId`, `stageId`, or `levelId` + `classId`), else the program
   * cards. Only the selected node's data is loaded. A class shows its page for the selected
   * term's live instance (`lessonId` / `editLessonId` are read by the page itself).
   */
  @inject()
  async index(
    { auth, inertia, request }: HttpContext,
    programTree: ProgramTreeService,
    classPages: ClassPageService
  ) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const query = await request.validateUsing(programSelectionValidator)
    const access = await programTree.accessFor(user, schoolId)
    const term = await programTree.termPicker(schoolId, query.termId ?? null)
    const termId = term.selectedTerm?.id ?? null

    const empty = {
      programs: [],
      program: null,
      level: null,
      // The class pane's class page (see ClassPageService), when the class runs this term.
      swimmingClass: null,
      activityBank: [],
      lessonPhases: [],
      lessonSkillBank: [],
      canManageLessons: false,
      roster: null,
      stageRows: {},
      classCards: {},
      levelLessonCounts: {},
      leadStageIds: null,
      instructorOptions: [],
      pendingInstructorOptions: [],
      curriculumLink: null,
      curriculumOptions: [],
    }

    // A Level, one of its stages, or a class within it.
    if (query.levelId || query.stageId) {
      const node = await programTree.levelNode(
        user,
        access,
        {
          levelId: query.levelId,
          stageId: query.stageId,
          curriculumClassId: query.levelId ? query.classId : undefined,
        },
        termId
      )
      const selected = {
        programId: node.level.programId,
        levelId: node.level.id,
        ...(node.stageId ? { stageId: node.stageId } : {}),
        ...(node.curriculumClassId ? { curriculumClassId: node.curriculumClassId } : {}),
      }

      return inertia.render('programs/index', {
        ...(await programTree.shellProps(user, access, term, selected)),
        ...empty,
        pane: node.curriculumClassId ? 'class' : node.stageId ? 'stage' : 'level',
        // The stage instructors panel is for staffing managers only.
        level: LevelTransformer.transform(
          node.level,
          schoolId,
          access.canStaff ? node.stageInstructors : null
        ).useVariant('forClassOption'),
        // The class's page for this term's live instance, under the class page's rules.
        // Instructor labels fall back to emails for staffing managers only.
        ...(node.instanceId !== null
          ? await classPages.forMember(user, node.instanceId, {
              instructorMembershipId: access.instructorMembershipId,
              withInstructorEmails: access.canStaff,
              termId,
              withRoster: access.canViewEnrolments,
            })
          : {}),
        stageRows: node.stageRows,
        classCards: node.classCards,
        levelLessonCounts: { [node.level.id]: node.levelLessonCount },
        leadStageIds: node.leadStageIds,
        instructorOptions: MembershipTransformer.transform(node.instructorOptions.memberships),
        pendingInstructorOptions: InvitationTransformer.transform(
          node.instructorOptions.invitations
        ),
        curriculumLink: node.curriculumLink,
        curriculumOptions: node.curriculumOptions,
      })
    }

    if (query.programId) {
      const node = await programTree.programNode(user, access, query.programId, termId)

      return inertia.render('programs/index', {
        ...(await programTree.shellProps(user, access, term, { programId: node.program.id })),
        ...empty,
        pane: 'program',
        program: ProgramTransformer.transform(node.program, schoolId),
        levelLessonCounts: node.levelLessonCounts,
      })
    }

    // Nothing selected: the program cards. Drafts only for program.manage.
    const programs = await Program.query()
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .if(!access.canManage, (programsQuery) =>
        programsQuery.withScopes((scopes) => scopes.active())
      )
      .withCount('levels')
      .orderBy('name')

    return inertia.render('programs/index', {
      ...(await programTree.shellProps(user, access, term, {})),
      ...empty,
      pane: 'landing',
      programs: ProgramTransformer.transform(programs, schoolId).useVariant('forCard'),
    })
  }

  async create({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()

    return inertia.render('programs/create', {
      curriculumOptions: await curriculumOptions(user.activeOrganisationId!),
    })
  }

  /** The old program page: opens the program in the Programs tree. */
  async show({ params, auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const program = await Program.query()
      .where('id', params.id)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .firstOrFail()
    const { termId } = await request.validateUsing(programSelectionValidator)

    return response
      .redirect()
      .toRoute(
        'programs.index',
        {},
        { qs: { programId: program.id, ...(termId ? { termId } : {}) } }
      )
  }

  @inject()
  async store(
    { auth, request, response, session }: HttpContext,
    authoring: ProgramAuthoringService
  ) {
    const user = auth.getUserOrFail()
    const organisation = await Organisation.findOrFail(user.activeOrganisationId!)
    // The Programs page term to return to, when the form carries one.
    const { termId } = await request.validateUsing(programSelectionValidator)
    const termQs = termId ? { termId } : {}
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

    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { programId: program.id, ...termQs } })
  }

  async edit({ params, auth, inertia, request }: HttpContext) {
    const user = auth.getUserOrFail()
    // The Programs page term this was opened from; the form returns to it.
    const { termId } = await request.validateUsing(programSelectionValidator)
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
      termId: termId ?? null,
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
    const { termId } = await request.validateUsing(programSelectionValidator)
    const termQs = termId ? { termId } : {}

    if (request.input('intent') === 'activate') {
      await program.activate()
      session.flash('success', 'Program activated.')
      return response
        .redirect()
        .toRoute('programs.index', {}, { qs: { programId: program.id, ...termQs } })
    }

    const payload = await request.validateUsing(updateProgramValidator, {
      meta: { programId: program.id, organisationId: program.organisationId },
    })
    await authoring.update(program, payload)

    session.flash('success', 'Program updated.')
    return response
      .redirect()
      .toRoute('programs.index', {}, { qs: { programId: program.id, ...termQs } })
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
    const { termId } = await request.validateUsing(programSelectionValidator)
    const termQs = termId ? { termId } : {}

    // Destructive: deletes the program's levels, stages, classes, and
    // lessons. The client must echo the program name to confirm.
    const confirmName = String(request.input('confirmName') ?? '').trim()
    if (confirmName !== program.name) {
      session.flash('error', 'Type the program name exactly to confirm deletion.')
      return response
        .redirect()
        .toRoute('programs.index', {}, { qs: { programId: program.id, ...termQs } })
    }

    await authoring.destroy(program)

    session.flash('success', `Program ${program.name} and everything under it removed.`)
    return response.redirect().toRoute('programs.index', {}, { qs: termQs })
  }
}
