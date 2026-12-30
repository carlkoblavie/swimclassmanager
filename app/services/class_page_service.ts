import { inject } from '@adonisjs/core'
import LessonPhaseService, { lessonPhaseOption } from '#services/lesson_phase_service'
import SkillBankSkill from '#models/skill_bank_skill'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import Term from '#models/term'
import type User from '#models/user'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'
import ClassRosterService from '#services/class_roster_service'
import { skillContent } from '#services/curriculum_class_content'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import StageInstructorService from '#services/stage_instructor_service'
import SchoolActivityCategoryTransformer from '#transformers/school_activity_category_transformer'
import SwimmingClassTransformer, { parseSkillIds } from '#transformers/swimming_class_transformer'
import { ClassInstructorRole } from '#values/class_instructor_role'

/**
 * A class's page, wherever it opens (its own page or the Programs tree): the class with its
 * lessons and their planning, the Activity Bank for planning, and whether this member may
 * manage the lessons.
 */
@inject()
export default class ClassPageService {
  constructor(
    protected activityBank: SchoolActivityBankService,
    protected capacity: ClassLessonCapacityService,
    protected staffing: StageInstructorService
  ) {}

  /**
   * The page for one of the school's classes. Instructors (`instructorMembershipId`) get no
   * lessons on a stage they don't staff, and only the stage's LEAD manages its lessons
   * (assistants read-only). Stage instructors show by name; their emails stand in for a
   * missing name only with `withInstructorEmails` (staffing managers). With `termId` (the
   * Programs tree's cycle) the page shows that cycle's lessons and schedules into it; without
   * it, every lesson.
   */
  async forMember(
    user: User,
    swimmingClassId: number,
    options: {
      instructorMembershipId: number | null
      withInstructorEmails: boolean
      termId?: number | null
      /** With `termId`: the cycle's class roster, children with their plan usage. */
      withRoster?: boolean
    }
  ) {
    const schoolId = user.activeSchoolId!
    const swimmingClass = await SwimmingClass.query()
      .where('id', swimmingClassId)
      .where('schoolId', schoolId)
      .preload('level', (levelQuery) => levelQuery.preload('program'))
      .preload('levelStage', (stageQuery) =>
        stageQuery.preload('skills', (skillQuery) => skillQuery.preload('activities'))
      )
      .withScopes((scopes) => scopes.withCurriculumContent())
      .preload('lessons', (lessonsQuery) =>
        lessonsQuery
          .if(options.termId, (query) => query.where('termId', options.termId!))
          .preload('coach', (coachQuery) => coachQuery.preload('user'))
          .preload('planSubmittedBy', (memberQuery) => memberQuery.preload('user'))
          .preload('planReviewedBy', (memberQuery) => memberQuery.preload('user'))
          .preload('planReviews', (reviewQuery) =>
            reviewQuery
              .preload('membership', (memberQuery) => memberQuery.preload('user'))
              .orderBy('id', 'desc')
          )
          .preload('lessonActivities', (activitiesQuery) =>
            activitiesQuery
              .preload('levelStageActivity')
              .preload('schoolActivity', (activityQuery) => activityQuery.preload('category'))
              .orderBy('position')
          )
          .orderBy('date')
      )
      .firstOrFail()
    // The cycle the page is about: its lessons, its lesson count and where scheduling goes.
    if (options.termId) {
      const term = await Term.query()
        .where('id', options.termId)
        .whereHas('swimYear', (query) => query.where('schoolId', schoolId))
        .preload('swimYear')
        .firstOrFail()
      swimmingClass.$setRelated('term', term)
    }

    let canManageLessons = options.instructorMembershipId === null
    let staffsStage = true
    if (options.instructorMembershipId !== null) {
      const staffing = await StageInstructor.query()
        .where('schoolId', schoolId)
        .where('levelStageId', swimmingClass.levelStageId)
        .where('membershipId', options.instructorMembershipId)
      if (staffing.length === 0) {
        swimmingClass.$setRelated('lessons', [])
        staffsStage = false
      }
      canManageLessons = staffing.some((row) => row.role === ClassInstructorRole.LEAD)
    }
    const term = (swimmingClass.$preloaded as { term?: Term }).term
    const roster =
      options.withRoster && term && staffsStage
        ? await new ClassRosterService().forClass(swimmingClass, term)
        : null

    // Lessons keep their own skills (history): resolve every lesson's skill ids against the
    // bank, not against the class's current curriculum skills.
    const lessonSkillIds = [
      ...new Set(swimmingClass.lessons.flatMap((lesson) => parseSkillIds(lesson.skills))),
    ]
    const lessonSkillBank =
      lessonSkillIds.length > 0
        ? await SkillBankSkill.query()
            .whereIn('id', lessonSkillIds)
            .where((query) =>
              query
                .where('organisationId', user.activeOrganisationId!)
                .orWhereNull('organisationId')
            )
        : []

    const levelLessonCounts = await this.capacity.countByLevelAndTerm(schoolId, [
      swimmingClass.levelId,
    ])
    const stageInstructors = await this.staffing.mapForSchool(
      schoolId,
      [swimmingClass.levelStageId],
      options.withInstructorEmails
    )
    // Every term of the school's swim years, to name each lesson's cycle.
    const schoolTerms = await Term.query().whereHas('swimYear', (query) =>
      query.where('schoolId', schoolId)
    )
    // The Activity Bank is scoped by the curriculum class's skills (untagged activities too).
    const bank = await this.activityBank.forOrganisation(
      user.activeOrganisationId!,
      this.activityBank.scopeFromSkills(
        swimmingClass.curriculumClass.skills.map((skill) => skill.id)
      )
    )

    return {
      swimmingClass: SwimmingClassTransformer.transform(
        swimmingClass,
        levelLessonCounts,
        stageInstructors,
        schoolTerms
      ),
      activityBank: SchoolActivityCategoryTransformer.transform(bank),
      lessonPhases: (
        await new LessonPhaseService().forOrganisation(user.activeOrganisationId!)
      ).map(lessonPhaseOption),
      lessonSkillBank: lessonSkillBank.map(skillContent),
      canManageLessons,
      roster,
    }
  }
}
