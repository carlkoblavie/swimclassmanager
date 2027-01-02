import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import mail from '@adonisjs/mail/services/main'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ParentFollowUpMail from '#mails/parent_follow_up'
import LessonReviewRequestMail from '#mails/lesson_review_request'
import LessonActivity from '#models/lesson_activity'
import LessonPlanReview from '#models/lesson_plan_review'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import ClassLesson from '#models/class_lesson'
import EnrollmentStage from '#models/enrollment_stage'
import LearnerAssessment from '#models/learner_assessment'
import LessonAttendance from '#models/lesson_attendance'
import LevelStageSkill from '#models/level_stage_skill'
import IncidentReport from '#models/incident_report'
import ParentFollowUp from '#models/parent_follow_up'
import StageInstructor from '#models/stage_instructor'
import {
  joinSchool,
  seedEnrolledChild,
  seedLinkedLevel,
  seedRoles,
  seedSwimYear,
  sendPageRequest,
} from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'
import { RoleName } from '#values/role'

/**
 * Two stages taught by different teachers, each with a class and a lesson today. Ama is on the
 * first stage and missed its last three lessons after attending the one before; Kojo is on the
 * second stage.
 */
async function seedCycle() {
  const admin = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
  await joinSchool(admin, school, RoleName.ADMINISTRATOR)
  const { swimYear, term } = await seedSwimYear(school)
  const linked = await seedLinkedLevel(school, { stageNames: ['Starter', 'Improver'] })
  const [starter, improver] = linked.levelStages
  const makeClass = (name: string, stageIndex: number) =>
    SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: linked.level.id,
      levelStageId: linked.levelStages[stageIndex].id,
      curriculumClassId: linked.curriculumClasses[stageIndex][0].id,
      name,
    }).create()
  const splash = await makeClass('Starter Splash', 0)
  const laps = await makeClass('Improver Laps', 1)
  const today = DateTime.now().setZone('Africa/Accra').startOf('day')
  for (const swimmingClass of [splash, laps]) {
    await ClassLesson.create({ swimmingClassId: swimmingClass.id, termId: term.id, date: today })
  }
  const past = []
  for (const days of [4, 3, 2, 1]) {
    past.push(
      await ClassLesson.create({
        swimmingClassId: splash.id,
        termId: term.id,
        date: today.minus({ days }),
      })
    )
  }

  const staff = async (role: string, stageId?: number) => {
    const user = await UserFactory.apply('completed').create()
    const membership = await joinSchool(user, school, role)
    if (stageId) {
      await StageInstructor.create({
        schoolId: school.id,
        levelStageId: stageId,
        membershipId: membership.id,
        invitationId: null,
        role: ClassInstructorRole.LEAD,
      })
    }
    return user
  }
  const teacher = await staff(RoleName.TEACHER, starter.id)
  await staff(RoleName.TEACHER, improver.id)

  const child = async (firstName: string, stages: typeof linked.levelStages) => {
    const seeded = await seedEnrolledChild({
      school,
      levelId: linked.level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      firstName,
    })
    for (const [index, stage] of stages.entries()) {
      await EnrollmentStage.create({
        enrollmentId: seeded.enrollment.id,
        levelStageId: stage.id,
        position: index + 1,
        status: index === 0 ? EnrollmentStageStatus.CURRENT : EnrollmentStageStatus.UPCOMING,
        startedAt: index === 0 ? DateTime.now().minus({ weeks: 3 }) : null,
        completedAt: null,
      })
    }
    return seeded
  }
  const ama = await child('Ama', [starter, improver])
  const kojo = await child('Kojo', [improver])
  for (const [index, lesson] of past.entries()) {
    await LessonAttendance.create({
      classLessonId: lesson.id,
      learnerId: ama.learner.id,
      status: index === 0 ? 'present' : 'absent',
    })
  }
  for (const name of ['Front float', 'Push and glide']) {
    await LevelStageSkill.create({
      levelStageId: starter.id,
      name,
      passCriteria: `${name} on their own`,
      description: null,
    })
  }
  const skills = await LevelStageSkill.query().where('levelStageId', starter.id)
  return { school, term, admin, teacher, staff, starter, improver, ama, kojo, skills, past }
}

test.group('Dashboard cycle view', (group) => {
  group.each.setup(async () => {
    await testUtils.db().truncate()
    await seedRoles()
  })

  test('a teacher sees only their own stage; an administrator sees every instructor and takes attendance', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, teacher, ama, kojo, past } = await seedCycle()

    await browserContext.loginAs(teacher)
    const page = await visit(route('home'))
    await page.assertVisible(page.getByRole('heading', { name: 'Your cycle' }))
    await page.assertVisible(page.getByText('Showing your lessons only'))
    await page.assertVisible(page.getByRole('button', { name: /Starter Splash/ }).first())
    await page.assertNotExists(page.getByRole('button', { name: /Improver Laps/ }))

    // Another teacher's learner stays hidden, and attendance belongs to the deck supervisor.
    const other = await page.request.get(
      route('learner_progress.show', { id: kojo.learner.id }, { qs: { termId: past[0].termId } })
    )
    assert.equal(other.status(), 404)
    await sendPageRequest(page, 'POST', urlFor('attendance.save', { id: past[1].id }), {
      marks: [{ learnerId: ama.learner.id, status: 'present' }],
    })
    const mark = await LessonAttendance.findByOrFail({
      classLessonId: past[1].id,
      learnerId: ama.learner.id,
    })
    assert.equal(mark.status, 'absent')

    await browserContext.clearCookies()
    await browserContext.loginAs(admin)
    const adminPage = await visit(route('home'))
    await adminPage.assertVisible(adminPage.getByRole('button', { name: /Starter Splash/ }).first())
    await adminPage.assertVisible(adminPage.getByRole('button', { name: /Improver Laps/ }).first())
    await adminPage.assertVisible(adminPage.getByPlaceholder('All instructors'))

    // Administrators take attendance alongside the deck supervisor.
    await sendPageRequest(adminPage, 'POST', urlFor('attendance.save', { id: past[1].id }), {
      marks: [{ learnerId: ama.learner.id, status: 'present' }],
    })
    await mark.refresh()
    assert.equal(mark.status, 'present')
  })

  test('the deck supervisor emails the parent of a learner who missed three lessons, once', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    using fake = mail.fake()
    const { staff, ama } = await seedCycle()
    const deck = await staff(RoleName.DECK_SUPERVISOR)
    await browserContext.loginAs(deck)

    const page = await visit(route('home'))
    const attention = page.getByRole('region', { name: 'Needs your attention' })
    await page.assertVisible(attention.getByText('has missed 3 lessons in a row'))
    // The deck supervisor acts only on absences, not on plans or reflections.
    await page.assertNotExists(attention.getByText('Lesson plans missing'))

    await attention.getByRole('button', { name: 'Follow up with parent' }).click()
    const dialog = page.getByRole('dialog')
    await page.assertVisible(dialog.getByText(ama.signup.contactEmail))
    await dialog.getByRole('button', { name: 'Send email' }).click()
    await page.assertVisible(attention.getByText(/Parent emailed/))

    fake.mails.assertQueued(
      ParentFollowUpMail,
      (sent) =>
        sent.message.hasTo(ama.signup.contactEmail) &&
        sent.message.hasReplyTo(deck.email) &&
        sent.message.hasSubject("We've missed Ama at swimming")
    )

    // A second send for the same missed lessons is refused.
    await sendPageRequest(
      page,
      'POST',
      urlFor('learner_progress.follow_up', { id: ama.learner.id }),
      {
        subject: 'Again',
        body: 'Again',
      }
    )
    const followUps = await ParentFollowUp.query().where('learnerId', ama.learner.id)
    assert.lengthOf(followUps, 1)
    assert.equal(followUps[0].missedLessons, 3)
  })

  test('a teacher scores every skill, then the head coach moves the learner on', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { staff, teacher, term, ama, skills, starter, improver } = await seedCycle()

    await browserContext.loginAs(teacher)
    const teacherPage = await visit(route('home'))
    const assess = (scores: { skillId: number; score: number }[]) =>
      sendPageRequest(
        teacherPage,
        'POST',
        urlFor('learner_progress.assessment', { id: ama.learner.id }),
        { termId: term.id, scores }
      )
    await assess([{ skillId: skills[0].id, score: 2 }])
    assert.isNull(await LearnerAssessment.findBy('learnerId', ama.learner.id))
    await assess(skills.map((skill) => ({ skillId: skill.id, score: 2 })))
    const assessment = await LearnerAssessment.findByOrFail('learnerId', ama.learner.id)
    assert.equal(assessment.total, skills.length * 2)
    assert.equal(assessment.maxTotal, skills.length * 2)

    const head = await staff(RoleName.HEAD_COACH)
    await browserContext.clearCookies()
    await browserContext.loginAs(head)
    const page = await visit(route('home'))
    await page
      .getByRole('button', { name: /Starter Splash/ })
      .first()
      .click()
    await page.getByRole('button', { name: /Ama Mensah/ }).click()
    await page.getByRole('tab', { name: 'Assessment' }).click()
    await page.getByRole('button', { name: 'Move on to Improver' }).click()
    await page.assertVisible(page.getByText('Ama moves on to Improver.'))

    const stages = await EnrollmentStage.query()
      .where('enrollmentId', ama.enrollment.id)
      .orderBy('position')
    assert.deepEqual(
      stages.map((stage) => [stage.levelStageId, stage.status]),
      [
        [starter.id, EnrollmentStageStatus.COMPLETED],
        [improver.id, EnrollmentStageStatus.CURRENT],
      ]
    )
  })

  test('the deck supervisor reports an incident and an administrator reviews it', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, staff, ama, kojo, past } = await seedCycle()
    const deck = await staff(RoleName.DECK_SUPERVISOR)
    const outsider = await staff(RoleName.TEACHER)

    await browserContext.loginAs(deck)
    const page = await visit(route('home'))
    await page
      .getByRole('button', { name: /Starter Splash/ })
      .first()
      .click()
    await page.getByRole('button', { name: 'Report incident' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Report an incident' })
    await dialog.getByLabel('Learners involved').click()
    await page.getByRole('option', { name: /^Ama/ }).click()
    await page.keyboard.press('Escape')
    await dialog.getByPlaceholder('Choose a type').click()
    await page.getByRole('option', { name: 'Injury' }).click()
    await dialog.getByLabel('What happened').fill('Slipped on the deck and grazed her knee.')
    await dialog.getByLabel('Action taken').fill('Cleaned and plastered.')
    await dialog.getByLabel('Parent has been informed').check()
    await dialog.getByRole('button', { name: 'Submit report' }).click()
    await page.assertVisible(page.getByText('Incident reported.'))

    const report = await IncidentReport.query().preload('learners').firstOrFail()
    assert.deepEqual(
      report.learners.map((learner) => learner.id),
      [ama.learner.id]
    )
    assert.equal(report.kind, 'injury')
    assert.isTrue(Boolean(report.parentInformed))
    assert.isNull(report.reviewedAt)

    // A teacher can't report on a lesson outside their own stages.
    await browserContext.clearCookies()
    await browserContext.loginAs(outsider)
    const outsiderPage = await visit(route('home'))
    await sendPageRequest(outsiderPage, 'POST', urlFor('incident_reports.store'), {
      lessonId: past[0].id,
      kind: 'other',
      whatHappened: 'Not my lesson',
    })
    assert.lengthOf(await IncidentReport.all(), 1)

    await browserContext.clearCookies()
    await browserContext.loginAs(admin)
    const adminPage = await visit(route('home'))
    const attention = adminPage.getByRole('region', { name: 'Needs your attention' })
    await adminPage.assertVisible(attention.getByText('Incidents to review · 1'))
    await adminPage.assertVisible(attention.getByText('Slipped on the deck and grazed her knee.'))
    await attention.getByRole('button', { name: 'Mark reviewed' }).click()
    await adminPage.assertVisible(adminPage.getByText('Incident marked as reviewed.'))
    await adminPage.assertNotExists(attention.getByText('Incidents to review'))
    await report.refresh()
    assert.isNotNull(report.reviewedAt)

    // A report can involve several learners, or none.
    await browserContext.clearCookies()
    await browserContext.loginAs(deck)
    const deckPage = await visit(route('home'))
    for (const learnerIds of [[ama.learner.id, kojo.learner.id], []]) {
      await sendPageRequest(deckPage, 'POST', urlFor('incident_reports.store'), {
        lessonId: past[0].id,
        kind: 'safety',
        whatHappened: `Report with ${learnerIds.length} learners`,
        learnerIds,
      })
    }
    const several = await IncidentReport.query()
      .where('whatHappened', 'Report with 2 learners')
      .preload('learners')
      .firstOrFail()
    assert.sameMembers(
      several.learners.map((learner) => learner.id),
      [ama.learner.id, kojo.learner.id]
    )
    const none = await IncidentReport.query()
      .where('whatHappened', 'Report with 0 learners')
      .preload('learners')
      .firstOrFail()
    assert.lengthOf(none.learners, 0)
  })

  test('a teacher submits a lesson plan, the head coach is emailed and approves it', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    using fake = mail.fake()
    const { school, staff, teacher, term, past } = await seedCycle()
    const head = await staff(RoleName.HEAD_COACH)
    const lesson = await ClassLesson.create({
      swimmingClassId: past[0].swimmingClassId,
      termId: term.id,
      date: DateTime.now().setZone('Africa/Accra').startOf('day').plus({ days: 2 }),
    })
    const category = await SchoolActivityCategory.create({
      organisationId: school.organisationId,
      name: 'Main',
      purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
      position: 1,
      isActive: true,
    })
    const drill = await SchoolActivity.create({
      organisationId: school.organisationId,
      schoolActivityCategoryId: category.id,
      levelId: null,
      levelStageId: null,
      name: 'Kick drill',
      focusArea: null,
      ledBy: LessonActivityLeader.INSTRUCTOR,
      description: null,
      successCue: null,
      durationMinutes: 10,
      position: 1,
      isActive: true,
    })
    await LessonActivity.create({
      classLessonId: lesson.id,
      schoolActivityId: drill.id,
      position: 1,
    })
    const lessonUrl = `/classes/${lesson.swimmingClassId}?lessonId=${lesson.id}`

    await browserContext.loginAs(teacher)
    const teacherPage = await visit(lessonUrl)
    const review = teacherPage.getByRole('region', { name: 'Plan review' })
    await teacherPage.assertVisible(review.getByText('Draft', { exact: true }))
    // Only reviewers approve.
    await teacherPage.assertNotExists(review.getByRole('button', { name: 'Approve' }))
    // Only approved plans print.
    assert.equal(
      await teacherPage.getByRole('button', { name: 'Print' }).getAttribute('aria-disabled'),
      'true'
    )
    await review.getByRole('button', { name: 'Submit for review' }).click()
    await teacherPage.assertVisible(review.getByText('Waiting for review', { exact: true }))

    fake.mails.assertQueued(
      LessonReviewRequestMail,
      (sent) =>
        sent.message.hasTo(head.email) &&
        sent.message.toJSON().message.text!.toString().includes(lessonUrl)
    )
    // Administrators aren't emailed while the school has a head coach.
    assert.lengthOf(fake.mails.queued(), 1)

    await browserContext.clearCookies()
    await browserContext.loginAs(head)
    const headHome = await visit(route('home'))
    const attention = headHome.getByRole('region', { name: 'Needs your attention' })
    // The plan opens beside the Dashboard, where the head coach approves it.
    await attention.getByRole('button', { name: 'Review plan' }).click()
    const headReview = headHome.getByRole('dialog').getByRole('region', { name: 'Plan review' })
    await headReview.getByRole('button', { name: 'Approve' }).click()
    await headHome.assertVisible(headReview.getByText('Approved', { exact: true }).first())
    await headHome.assertPath('/dashboard')
    await lesson.refresh()
    assert.equal(lesson.planStatus, 'approved')
    const classPage = await visit(lessonUrl)
    assert.equal(
      await classPage.getByRole('button', { name: 'Print' }).getAttribute('aria-disabled'),
      'false'
    )

    // The teacher's next change makes the plan a draft again.
    await browserContext.clearCookies()
    await browserContext.loginAs(teacher)
    const editPage = await visit(lessonUrl)
    await sendPageRequest(
      editPage,
      'PATCH',
      urlFor('class_lessons.activities_update', { id: lesson.id }),
      { schoolActivityIds: [drill.id], schoolActivityDurations: [15] }
    )
    await lesson.refresh()
    assert.equal(lesson.planStatus, 'draft')
    // Every step stays in the review log, oldest first.
    const log = await LessonPlanReview.query().where('classLessonId', lesson.id).orderBy('id')
    assert.deepEqual(
      log.map((entry) => entry.action),
      ['submitted', 'approved', 'reopened']
    )

    // A lesson that has been taught can't be planned.
    await sendPageRequest(
      editPage,
      'PATCH',
      urlFor('class_lessons.activities_update', { id: past[1].id }),
      { schoolActivityIds: [drill.id], schoolActivityDurations: [15] }
    )
    assert.lengthOf(await LessonActivity.query().where('classLessonId', past[1].id), 0)
  })

  test('a teacher writes how a taught lesson went; another teacher cannot', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { staff, teacher, past, improver } = await seedCycle()
    await browserContext.loginAs(teacher)
    const page = await visit(route('home'))
    await page
      .getByRole('button', { name: /Starter Splash/ })
      .first()
      .click()
    await page.getByRole('button', { name: 'How did it go?' }).first().click()
    const drawer = page.getByRole('dialog')
    await drawer.getByLabel('The good').fill('Everyone floated on their own.')
    await drawer.getByLabel('The ugly').fill('Two learners swallowed water.')
    await drawer.getByRole('button', { name: 'Save comment' }).click()
    await page.assertVisible('text=Lesson comment saved.')

    const lesson = await ClassLesson.query()
      .where('swimmingClassId', past[0].swimmingClassId)
      .whereNotNull('debriefedAt')
      .firstOrFail()
    assert.equal(lesson.debriefGood, 'Everyone floated on their own.')
    assert.isNull(lesson.debriefBad)

    // A teacher of another stage can't comment on this lesson.
    const other = await staff(RoleName.TEACHER, improver.id)
    await browserContext.clearCookies()
    await browserContext.loginAs(other)
    const otherPage = await visit(route('home'))
    await sendPageRequest(otherPage, 'POST', urlFor('class_lessons.debrief', { id: lesson.id }), {
      good: 'Not mine',
    })
    await lesson.refresh()
    assert.equal(lesson.debriefGood, 'Everyone floated on their own.')
  })
  test('an admin pauses a learner: they leave the register and alerts, keep their enrolment, and come back on resume', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { admin, ama, past } = await seedCycle()
    await browserContext.loginAs(admin)
    const onRegister = async () => {
      const response = await page.request.get(route('attendance.show', { id: past[1].id }))
      const body = (await response.json()) as { roster: Array<{ learnerId: number }> }
      return body.roster.some((row) => row.learnerId === ama.learner.id)
    }

    const page = await visit(route('enrolment.index'))
    assert.isTrue(await onRegister())
    await page.getByRole('button', { name: /More actions for Ama/ }).click()
    await page.getByRole('menuitem', { name: 'Pause enrolment' }).click()
    await page.getByLabel('Reason (optional)').fill('Travelling until February')
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await page.assertVisible(page.getByText('Paused · Travelling until February'))

    await ama.enrollment.refresh()
    assert.equal(ama.enrollment.status, 'active')
    assert.isNotNull(ama.enrollment.pausedAt)
    assert.isFalse(await onRegister())
    const home = await visit(route('home'))
    const attention = home.getByRole('region', { name: 'Needs your attention' })
    await home.assertNotExists(attention.getByText('has missed 3 lessons in a row'))

    const enrolment = await visit(route('enrolment.index'))
    await enrolment.getByRole('button', { name: /More actions for Ama/ }).click()
    await enrolment.getByRole('menuitem', { name: 'Resume enrolment' }).click()
    await enrolment.getByRole('button', { name: 'Resume', exact: true }).click()
    await enrolment.assertNotExists(enrolment.getByText('Paused · Travelling until February'))
    assert.isTrue(await onRegister())
  })
})
