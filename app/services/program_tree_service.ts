import { DateTime } from 'luxon'
import CurriculumStage from '#models/curriculum_stage'
import Membership from '#models/membership'
import Program from '#models/program'
import SwimYear from '#models/swim_year'
import SwimmingClass from '#models/swimming_class'
import type Term from '#models/term'
import type User from '#models/user'
import { permissions } from '#start/permissions'
import SwimYearTransformer from '#transformers/swim_year_transformer'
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
  canViewClasses: boolean
  /** Picks instructors, so may receive the member list. */
  canStaff: boolean
  /** Set for teachers and assistant coaches: they only see the stages they staff. */
  instructorMembershipId: number | null
}

/**
 * The Programs tree shown beside every Programs page, the term picker above it,
 * and who may see what in it.
 */
export default class ProgramTreeService {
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
      canViewClasses: access?.allows('class.view') ?? false,
      canStaff: canManage || (access?.allows('class.manage') ?? false),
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
  async treeFor(user: User, schoolId: number, termId: number | null): Promise<ProgramTreeNode[]> {
    const access = await this.accessFor(user, schoolId)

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
        .where('termId', termId)
        .whereNull('cancelledAt')
        .whereNotNull('curriculumClassId')
        .whereIn(
          'levelId',
          levels.map((level) => level.id)
        )
        .has('lessons')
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
  async shellProps(user: User, requestedTermId: number | null, selected: ProgramTreeSelection) {
    const schoolId = user.activeSchoolId!
    const { termYears, selectedTerm } = await this.termPicker(schoolId, requestedTermId)

    return {
      tree: await this.treeFor(user, schoolId, selectedTerm?.id ?? null),
      termOptions: SwimYearTransformer.transform(termYears),
      selectedTermId: selectedTerm?.id ?? null,
      selected,
    }
  }
}
