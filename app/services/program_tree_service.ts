import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import Invitation from '#models/invitation'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import Membership from '#models/membership'
import Program from '#models/program'
import StageInstructor from '#models/stage_instructor'
import SwimYear from '#models/swim_year'
import ClassLesson from '#models/class_lesson'
import SwimmingClass from '#models/swimming_class'
import type Term from '#models/term'
import type User from '#models/user'
import { permissions } from '#start/permissions'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'
import CurriculumOutlineService, { type LevelClassRow } from '#services/curriculum_outline_service'
import { curriculumOptions } from '#services/curriculum_options'
import StageInstructorService from '#services/stage_instructor_service'
import SwimYearTransformer from '#transformers/swim_year_transformer'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

/** One program in the Programs tree: Program → Level → Level stage → curriculum class. */
export type ProgramTreeNode = {
  id: number
  name: string
  active: boolean
  levels: {
    id: number
    name: string
    stages: {
      /** The Level stage id. */
      id: number
      position: number
      name: string
      classes: { curriculumClassId: number; name: string; hasLessons: boolean }[]
    }[]
  }[]
}

/** The node a Programs page shows; the tree expands the path to it. */
export type ProgramTreeSelection = {
  programId?: number
  levelId?: number
  stageId?: number
  curriculumClassId?: number
}

/** What a member may see on the Programs pages. */
export type ProgramAccess = {
  canManage: boolean
  /** Opens the Programs tree (program.manage or lesson.generate). */
  canOpenTree: boolean
  canViewClasses: boolean
  /** Picks instructors, so may receive the member list. */
  canStaff: boolean
  /** Sees enrolled children and their plan usage (the class roster). */
  canViewEnrolments: boolean
  /** Set for teachers and assistant coaches: they only see the stages they staff. */
  instructorMembershipId: number | null
}

/**
 * The Programs tree shown beside every Programs page, the term picker above it,
 * who may see what in it, and what each selected node shows on the right.
 */
@inject()
export default class ProgramTreeService {
  constructor(
    protected outline: CurriculumOutlineService,
    protected capacity: ClassLessonCapacityService,
    protected staffing: StageInstructorService
  ) {}

  async accessFor(user: User, schoolId: number): Promise<ProgramAccess> {
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .preload('roles')
      .first()
    const access = membership ? await permissions.createAccessFor(membership) : undefined
    const canManage = access?.allows('program.manage') ?? false
    const instructor = membership?.roles.some(
      (role) => role.name === RoleName.TEACHER || role.name === RoleName.ASSISTANT_COACH
    )

    return {
      canManage,
      canOpenTree: canManage || (access?.allows('lesson.generate') ?? false),
      canViewClasses: access?.allows('class.view') ?? false,
      canStaff: canManage || (access?.allows('class.manage') ?? false),
      canViewEnrolments: access?.allows('enrolment.view') ?? false,
      instructorMembershipId: instructor && membership ? membership.id : null,
    }
  }

  /**
   * Terms of ongoing and upcoming swim years, and the selected one: the requested
   * term, else the term running today, else the next one to start.
   */
  async termPicker(schoolId: number, requestedTermId: number | null) {
    const today = DateTime.now().toISODate()!
    const termYears = await SwimYear.query()
      .where('schoolId', schoolId)
      .where('endsOn', '>=', today)
      .preload('terms', (termsQuery) => termsQuery.orderBy('position'))
      .orderBy('startsOn')
    const terms = termYears
      .flatMap((swimYear) => swimYear.terms)
      .toSorted((a, b) => a.startsOn.toMillis() - b.startsOn.toMillis())
    const selectedTerm: Term | null =
      terms.find((term) => term.id === requestedTermId) ??
      terms.find(
        (term) => term.startsOn.toISODate()! <= today && term.endsOn.toISODate()! >= today
      ) ??
      terms.find((term) => term.startsOn.toISODate()! > today) ??
      null

    return { termYears, selectedTerm }
  }

  /**
   * Programs the member may open (drafts only with program.manage), their Levels,
   * the Level stages of each Level's curriculum and the curriculum classes in them.
   * `hasLessons` marks classes with lessons in the term; instructors only see
   * markers on stages they staff, and members without class.view see none.
   */
  async treeFor(
    user: User,
    schoolId: number,
    access: ProgramAccess,
    termId: number | null
  ): Promise<ProgramTreeNode[]> {
    const programs = await Program.query()
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .if(!access.canManage, (query) => query.withScopes((scopes) => scopes.active()))
      .preload('levels', (levels) =>
        levels.preload('stages', (stages) => stages.orderBy('position')).orderBy('id')
      )
      .orderBy('name')
    const levels = programs.flatMap((program) => program.levels)

    // Curriculum stages with their classes, once per curriculum shared by several Levels.
    const curriculumIds = [
      ...new Set(levels.flatMap((level) => (level.curriculumId ? [level.curriculumId] : []))),
    ]
    const curriculumStages =
      curriculumIds.length > 0
        ? await CurriculumStage.query()
            .whereIn('curriculumId', curriculumIds)
            .preload('placements', (placements) =>
              placements.preload('curriculumClass', (query) => query.select('id', 'name'))
            )
        : []
    const stageAt = new Map(
      curriculumStages.map((stage) => [`${stage.curriculumId}:${stage.position}`, stage])
    )

    // Which (Level, curriculum class) pairs have lessons in the selected term.
    const withLessons = new Set<string>()
    if (access.canViewClasses && termId !== null && levels.length > 0) {
      const instances = await SwimmingClass.query()
        .select('levelId', 'curriculumClassId')
        .where('schoolId', schoolId)
        .whereNull('cancelledAt')
        .whereNotNull('curriculumClassId')
        .whereIn(
          'levelId',
          levels.map((level) => level.id)
        )
        .whereHas('lessons', (lessonsQuery) => lessonsQuery.where('termId', termId))
        .if(access.instructorMembershipId !== null, (query) =>
          query.whereExists((existsQuery) => {
            existsQuery
              .from('stage_instructors')
              .whereColumn('stage_instructors.level_stage_id', 'swimming_classes.level_stage_id')
              .where('stage_instructors.school_id', schoolId)
              .where('stage_instructors.membership_id', access.instructorMembershipId!)
          })
        )
      for (const instance of instances) {
        withLessons.add(`${instance.levelId}:${instance.curriculumClassId}`)
      }
    }

    return programs.map((program) => ({
      id: program.id,
      name: program.name,
      active: program.isActive,
      levels: program.levels.map((level) => ({
        id: level.id,
        name: level.name,
        // A Level shows its curriculum's first `stageCount` stages; none without a curriculum.
        stages:
          level.curriculumId === null
            ? []
            : level.stages.flatMap((stage) => {
                if (level.stageCount !== null && stage.position > level.stageCount) {
                  return []
                }
                const curriculumStage = stageAt.get(`${level.curriculumId}:${stage.position}`)
                if (!curriculumStage) {
                  return []
                }
                return [
                  {
                    id: stage.id,
                    position: stage.position,
                    name: stage.name,
                    classes: curriculumStage.placements.map((placement) => ({
                      curriculumClassId: placement.curriculumClassId,
                      name: placement.curriculumClass.name,
                      hasLessons: withLessons.has(`${level.id}:${placement.curriculumClassId}`),
                    })),
                  },
                ]
              }),
      })),
    }))
  }

  /** The props every Programs page passes to its tree shell. */
  async shellProps(
    user: User,
    access: ProgramAccess,
    term: Awaited<ReturnType<ProgramTreeService['termPicker']>>,
    selected: ProgramTreeSelection
  ) {
    const schoolId = user.activeSchoolId!
    const { termYears, selectedTerm } = term

    return {
      tree: await this.treeFor(user, schoolId, access, selectedTerm?.id ?? null),
      termOptions: SwimYearTransformer.transform(termYears),
      selectedTermId: selectedTerm?.id ?? null,
      selected,
    }
  }

  /**
   * A selected program: its Levels (curriculum, this school's fee and availability) and
   * each Level's lessons in the term. Drafts only open with program.manage.
   */
  async programNode(user: User, access: ProgramAccess, programId: number, termId: number | null) {
    const schoolId = user.activeSchoolId!
    const program = await Program.query()
      .where('id', programId)
      .withScopes((scopes) => scopes.forOrganisation(user.activeOrganisationId!))
      .if(!access.canManage, (query) => query.withScopes((scopes) => scopes.active()))
      .preload('levels', (levels) =>
        levels
          .preload('curriculum', (query) => query.preload('stages'))
          .preload('schoolLevelSettings', (settings) => settings.where('schoolId', schoolId))
          .preload('stages', (stages) => stages.orderBy('position'))
          .orderBy('id')
      )
      .firstOrFail()
    const levelLessonCounts = await this.capacity.countByLevel(
      schoolId,
      program.levels.map((level) => level.id),
      termId
    )

    return {
      program,
      levelLessonCounts: Object.fromEntries(levelLessonCounts) as Record<number, number>,
    }
  }

  /** The Level's linked stages placing the curriculum class (a class opens only there). */
  protected placement(level: Level, curriculumClassId: number) {
    return CurriculumStageClass.query()
      .where('curriculumClassId', curriculumClassId)
      .where('curriculumId', level.curriculumId ?? 0)
      .whereHas('stage', (stageQuery) =>
        stageQuery
          .whereIn(
            'position',
            level.stages.map((levelStage) => levelStage.position)
          )
          .if(level.stageCount !== null, (query) =>
            query.where('position', '<=', level.stageCount!)
          )
      )
  }

  /**
   * The class's Level, when the member may open it in the tree (drafts only with
   * program.manage), with its stages; else null.
   */
  async treeLevel(access: ProgramAccess, levelId: number) {
    if (!access.canOpenTree) {
      return null
    }
    return Level.query()
      .where('id', levelId)
      .if(!access.canManage, (query) =>
        query.whereHas('program', (programQuery) => programQuery.whereNotNull('activatedAt'))
      )
      .preload('stages')
      .first()
  }

  /**
   * The cycle a class opens on in the tree: a linked lesson's cycle; else the cycle of the
   * class's next lesson, else of its latest; null for a class without lessons (the tree's
   * current cycle). Undefined when that cycle is not on offer in the term picker (a past swim
   * year): the class then keeps its own page.
   */
  async treeTermFor(
    swimmingClass: SwimmingClass,
    lessonId?: number
  ): Promise<number | null | undefined> {
    const { termYears } = await this.termPicker(swimmingClass.schoolId, null)
    const offered = new Set(termYears.flatMap((swimYear) => swimYear.terms.map((term) => term.id)))
    const lessons = await ClassLesson.query()
      .where('swimmingClassId', swimmingClass.id)
      .select('id', 'termId', 'date')
      .orderBy('date')
    const linked = lessonId ? lessons.find((lesson) => lesson.id === lessonId) : undefined
    if (linked) {
      return linked.termId !== null && offered.has(linked.termId) ? linked.termId : undefined
    }
    if (lessons.length === 0) {
      return null
    }
    const today = DateTime.now().toISODate()!
    const onOffer = lessons.filter((lesson) => lesson.termId !== null && offered.has(lesson.termId))
    const shown = onOffer.find((lesson) => lesson.date.toISODate()! >= today) ?? onOffer.at(-1)
    return shown ? shown.termId : undefined
  }

  /**
   * Whether the class opens as a class selection in the tree: for members who can open the
   * tree, a live (not cancelled) class in a Level they may see whose stages place its
   * curriculum class, on a cycle the term picker offers (see `treeTermFor`).
   */
  async opensInTree(access: ProgramAccess, swimmingClass: SwimmingClass, lessonId?: number) {
    if (
      !access.canOpenTree ||
      swimmingClass.isCancelled ||
      swimmingClass.curriculumClassId === null
    ) {
      return false
    }
    if ((await this.treeTermFor(swimmingClass, lessonId)) === undefined) {
      return false
    }
    const level = await this.treeLevel(access, swimmingClass.levelId)
    if (!level) {
      return false
    }
    return (await this.placement(level, swimmingClass.curriculumClassId).first()) !== null
  }

  /**
   * A selected Level, or one of its stages, or one curriculum class in it: the Level, its
   * stages' curriculum classes and the term's live class instances, narrowed to the stage or
   * class when one is selected. Keeps the Programs page's rules: instructors only receive
   * instances of stages they staff and may schedule only on stages they lead; the member
   * list goes to staffing managers only; the curriculum link to program managers only.
   */
  async levelNode(
    user: User,
    access: ProgramAccess,
    selection: { levelId?: number; stageId?: number; curriculumClassId?: number },
    termId: number | null
  ) {
    const schoolId = user.activeSchoolId!
    const organisationId = user.activeOrganisationId!

    // LevelStage has no organisation column: this lookup is safe only because the
    // organisation-filtered Level query below 404s for a stage of another organisation.
    const stage = selection.stageId
      ? await LevelStage.query()
          .where('id', selection.stageId)
          .if(selection.levelId, (query) => query.where('levelId', selection.levelId!))
          .firstOrFail()
      : null
    // Levels of draft programs stay hidden until the program is active.
    const level = await Level.query()
      .where('id', stage?.levelId ?? selection.levelId ?? 0)
      .withScopes((scopes) => scopes.forOrganisation(organisationId))
      .if(!access.canManage, (query) =>
        query.whereHas('program', (programQuery) => programQuery.whereNotNull('activatedAt'))
      )
      .preload('program')
      .preload('curriculum', (query) => query.preload('stages'))
      .preload('schoolLevelSettings', (settings) => settings.where('schoolId', schoolId))
      .preload('stages', (stages) => stages.orderBy('position'))
      .firstOrFail()
    const curriculumClass = selection.curriculumClassId
      ? await CurriculumClass.query()
          .where('id', selection.curriculumClassId)
          .where('organisationId', organisationId)
          .firstOrFail()
      : null
    const curriculumClassId = curriculumClass?.id ?? null
    // A class opens only within a Level whose linked stages place it.
    if (curriculumClassId !== null) {
      await this.placement(level, curriculumClassId).firstOrFail()
    }
    // Staffing and scheduling belong to the stage and class panes; the Level pane only lists
    // its classes as cards.
    const showsStages = stage !== null || curriculumClassId !== null

    // Live classes visible to this member: instructors only on stages they staff. A class runs
    // in every cycle; its lessons carry the cycle.
    const liveInstances = () =>
      SwimmingClass.query()
        .where('schoolId', schoolId)
        .where('levelId', level.id)
        .whereNull('cancelledAt')
        .if(stage, (query) => query.where('levelStageId', stage!.id))
        .if(curriculumClassId !== null, (query) =>
          query.where('curriculumClassId', curriculumClassId!)
        )
        .if(access.instructorMembershipId !== null, (query) =>
          query.whereExists((existsQuery) => {
            existsQuery
              .from('stage_instructors')
              .whereColumn('stage_instructors.level_stage_id', 'swimming_classes.level_stage_id')
              .where('stage_instructors.school_id', schoolId)
              .where('stage_instructors.membership_id', access.instructorMembershipId!)
          })
        )
    const seesInstances = access.canViewClasses && termId !== null

    // The Level and stage panes: one light card per curriculum class (name, aim and the
    // term's lesson count), keyed by Level stage.
    const classCards: Record<
      number,
      { curriculumClassId: number; name: string; aim: string | null; lessonCount: number }[]
    > = {}
    if (curriculumClassId === null && level.curriculumId !== null) {
      const lessonCounts = new Map<number, number>()
      if (seesInstances) {
        const counted = await liveInstances()
          .select('id', 'curriculumClassId')
          .whereNotNull('curriculumClassId')
          .withCount('lessons', (lessonsQuery) => lessonsQuery.where('termId', termId!))
        for (const instance of counted) {
          lessonCounts.set(
            instance.curriculumClassId!,
            (lessonCounts.get(instance.curriculumClassId!) ?? 0) +
              Number(instance.$extras.lessons_count ?? 0)
          )
        }
      }
      const levelStageAt = new Map(
        level.stages.map((levelStage) => [levelStage.position, levelStage.id])
      )
      const curriculumStages = await CurriculumStage.query()
        .where('curriculumId', level.curriculumId)
        .if(level.stageCount !== null, (query) => query.where('position', '<=', level.stageCount!))
        .if(stage, (query) => query.where('position', stage!.position))
        .preload('placements', (placements) =>
          placements
            .preload('curriculumClass', (query) => query.select('id', 'name', 'mainObjective'))
            .orderBy('position')
        )
      for (const curriculumStage of curriculumStages) {
        const levelStageId = levelStageAt.get(curriculumStage.position)
        if (levelStageId === undefined) {
          continue
        }
        classCards[levelStageId] = curriculumStage.placements.map((placement) => ({
          curriculumClassId: placement.curriculumClassId,
          name: placement.curriculumClass.name,
          aim: placement.curriculumClass.mainObjective,
          lessonCount: lessonCounts.get(placement.curriculumClassId) ?? 0,
        }))
      }
    }

    // The class pane: the class's curriculum content and its live instance this term.
    const stageRows: Record<number, LevelClassRow[]> = {}
    if (curriculumClassId !== null) {
      for (const [levelStageId, rows] of await this.outline.levelClasses(level)) {
        const shown = rows.filter((row) => row.curriculumClassId === curriculumClassId)
        if (shown.length > 0) {
          stageRows[levelStageId] = shown
        }
      }
    }
    // The class's live record when it has lessons this term (its page shows them). Instructors get it on any
    // stage, as on the class page; the class page then withholds lessons on stages they don't
    // staff.
    const instance =
      curriculumClassId !== null && seesInstances
        ? await SwimmingClass.query()
            .select('id')
            .where('schoolId', schoolId)
            .where('levelId', level.id)
            .where('curriculumClassId', curriculumClassId)
            .whereNull('cancelledAt')
            // Without lessons this cycle the class shows its unscheduled state.
            .whereHas('lessons', (lessonsQuery) => lessonsQuery.where('termId', termId!))
            .orderBy('id')
            .first()
        : null
    const stageInstructors = await this.staffing.mapForSchool(
      schoolId,
      showsStages ? level.stages.map((levelStage) => levelStage.id) : []
    )

    // Which stages this user may schedule for: instructors only their LEAD
    // stages; everyone else gets null = no per-stage restriction.
    let leadStageIds: number[] | null = null
    if (showsStages && access.instructorMembershipId !== null) {
      const leadRows = await StageInstructor.query()
        .where('schoolId', schoolId)
        .where('membershipId', access.instructorMembershipId)
        .where('role', ClassInstructorRole.LEAD)
        .select('levelStageId')
      leadStageIds = leadRows.map((row) => row.levelStageId)
    }

    // Teachers and head coaches feed the stage instructor picker; only staffing
    // managers receive the member list.
    const instructorMemberships =
      showsStages && access.canStaff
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
    const pendingInvitations =
      showsStages && access.canStaff
        ? await Invitation.query()
            .where('schoolId', schoolId)
            .whereHas('role', (roleQuery) =>
              roleQuery.whereIn('name', [RoleName.TEACHER, RoleName.ASSISTANT_COACH])
            )
            .whereNull('acceptedAt')
            .orderBy('id')
        : []

    const levelLessonCounts = await this.capacity.countByLevel(schoolId, [level.id], termId)

    return {
      level,
      stageId: stage?.id ?? null,
      curriculumClassId,
      stageRows,
      instanceId: instance?.id ?? null,
      classCards,
      // The Level's lesson cap is per term: the header counts the selected term's lessons.
      levelLessonCount: levelLessonCounts.get(level.id) ?? 0,
      stageInstructors,
      leadStageIds,
      instructorMemberships,
      pendingInvitations,
      curriculumLink: access.canManage
        ? {
            curriculumId: level.curriculumId,
            stageCount: level.stageCount,
            curriculumName: level.curriculum?.name ?? null,
          }
        : null,
      curriculumOptions: access.canManage
        ? await curriculumOptions(organisationId, level.curriculumId ? [level.curriculumId] : [])
        : [],
    }
  }
}
