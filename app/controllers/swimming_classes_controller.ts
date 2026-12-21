import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Membership from '#models/membership'
import StageInstructor from '#models/stage_instructor'
import SwimmingClass from '#models/swimming_class'
import ClassLessonCapacityService from '#services/class_lesson_capacity_service'
import StageInstructorService from '#services/stage_instructor_service'
import ClassPageService from '#services/class_page_service'
import ProgramTreeService from '#services/program_tree_service'
import Term from '#models/term'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { EnrollmentStatus } from '#values/enrollment_status'
import SwimmingClassTransformer from '#transformers/swimming_class_transformer'
import { programSelectionValidator } from '#validators/program'
import { RoleName } from '#values/role'

export default class SwimmingClassesController {
  /**
   * Display the school's day-based classes
   */
  async index({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const membership = await Membership.query()
      .where('schoolId', schoolId)
      .where('userId', user.id)
      .preload('roles')
      .first()
    const isInstructor = membership?.roles.some(
      (role) => role.name === RoleName.TEACHER || role.name === RoleName.ASSISTANT_COACH
    )

    const classes = await SwimmingClass.query()
      .where('schoolId', schoolId)
      // Instructors only see classes in stages they staff.
      .if(Boolean(isInstructor && membership), (query) =>
        query.whereExists((existsQuery) => {
          existsQuery
            .from('stage_instructors')
            .whereColumn('stage_instructors.level_stage_id', 'swimming_classes.level_stage_id')
            .where('stage_instructors.school_id', schoolId)
            .where('stage_instructors.membership_id', membership!.id)
        })
      )
      .preload('level', (levelQuery) => levelQuery.preload('program'))
      .preload('levelStage')
      .withScopes((scopes) => scopes.withCurriculumContent())
      .preload('lessons', (lessonsQuery) =>
        lessonsQuery.preload('coach', (coachQuery) => coachQuery.preload('user')).orderBy('date')
      )
      .withCount('enrollments', (enrollmentsQuery) => {
        enrollmentsQuery.where('status', EnrollmentStatus.ACTIVE).as('enrolledCount')
      })
      .orderBy('levelStageId')
      .orderBy('name')
    const levelLessonCounts = await new ClassLessonCapacityService().countByLevelAndTerm(
      schoolId,
      classes.map((swimmingClass) => swimmingClass.levelId)
    )
    const stageInstructors = await new StageInstructorService().mapForSchool(
      schoolId,
      classes.map((swimmingClass) => swimmingClass.levelStageId)
    )
    // Every term of the school's swim years, to derive each lesson's cycle from its date.
    const schoolTerms = await Term.query().whereHas('swimYear', (query) =>
      query.where('schoolId', schoolId)
    )

    // Stages this instructor leads; null for managers (no lead/assist split).
    let leadStageIds: number[] | null = null
    if (isInstructor && membership) {
      const leadRows = await StageInstructor.query()
        .where('schoolId', schoolId)
        .where('membershipId', membership.id)
        .where('role', ClassInstructorRole.LEAD)
        .select('levelStageId')
      leadStageIds = leadRows.map((row) => row.levelStageId)
    }

    return inertia.render('classes/index', {
      classes: SwimmingClassTransformer.transform(
        classes,
        levelLessonCounts,
        stageInstructors,
        schoolTerms
      ),
      leadStageIds,
    })
  }

  /**
   * A class with its planned lessons. Members who can open Programs see a live class in the
   * Programs tree (its Level, curriculum class and term selected, keeping the lesson deep
   * links); everyone else, and cancelled classes, get the class page on its own.
   */
  @inject()
  async show(
    { auth, inertia, params, request, response, session }: HttpContext,
    programTree: ProgramTreeService,
    classPages: ClassPageService
  ) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!
    const swimmingClass = await SwimmingClass.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()
    const access = await programTree.accessFor(user, schoolId)

    const { lessonId, editLessonId } = await request.validateUsing(programSelectionValidator)
    if (await programTree.opensInTree(access, swimmingClass, lessonId ?? editLessonId)) {
      // Lesson saves redirect here with a flash message: keep it for the tree.
      session.reflash()
      // A lesson link opens on that lesson's cycle, else on the class's next (or latest) one.
      const termId = await programTree.treeTermFor(swimmingClass, lessonId ?? editLessonId)
      return response.redirect().toRoute(
        'programs.index',
        {},
        {
          qs: {
            ...(termId ? { termId } : {}),
            levelId: swimmingClass.levelId,
            classId: swimmingClass.curriculumClassId,
            ...(lessonId ? { lessonId } : {}),
            ...(editLessonId ? { editLessonId } : {}),
          },
        }
      )
    }

    return inertia.render('classes/show', {
      ...(await classPages.forMember(user, swimmingClass.id, {
        instructorMembershipId: access.instructorMembershipId,
        // Instructor labels fall back to emails for staffing managers only.
        withInstructorEmails: access.canStaff,
      })),
      // The program and Level link into the tree only when this member may open them there.
      linksToTree: (await programTree.treeLevel(access, swimmingClass.levelId)) !== null,
    })
  }
}
