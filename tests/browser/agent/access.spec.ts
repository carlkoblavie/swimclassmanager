import { createHash, randomBytes } from 'node:crypto'
import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { SchoolFactory } from '#database/factories/school_factory'
import { UserFactory } from '#database/factories/user_factory'
import { DateTime } from 'luxon'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import Enrollment from '#models/enrollment'
import EnrollmentStage from '#models/enrollment_stage'
import Learner from '#models/learner'
import LessonActivity from '#models/lesson_activity'
import LessonPlanReview from '#models/lesson_plan_review'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import LevelStage from '#models/level_stage'
import Plan from '#models/plan'
import Purchase from '#models/purchase'
import Signup from '#models/signup'
import TermPayment from '#models/term_payment'
import AgentAction from '#models/agent_action'
import AgentGrant from '#models/agent_grant'
import Membership from '#models/membership'
import AgentAuthService from '#services/agent_auth_service'
import { AgentToolError } from '#services/agent_read_tools'
import {
  addPlans,
  assignStages,
  pauseLearners,
  resumeLearners,
  reviewLessonPlans,
  signUpLearners,
  updateFamilies,
  withdrawLearners,
} from '#services/agent_write_tools'
import StageInstructor from '#models/stage_instructor'
import { findLearners, viewLessons, weekAhead } from '#services/agent_read_tools'
import {
  joinSchool,
  seedEnrolledChild,
  seedLinkedLevel,
  putLevelsOnSale,
  seedCurriculum,
  seedRoles,
  seedSwimYear,
} from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'
import { EnrollmentStatus } from '#values/enrollment_status'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import { LessonPlanStatus } from '#values/lesson_plan_status'
import { RoleName } from '#values/role'

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'

test.group('Agent access', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('an admin connects an assistant with OAuth, it calls a tool over MCP, and disconnecting ends it', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const teacher = await UserFactory.apply('completed').create()
    await joinSchool(teacher, school, RoleName.TEACHER)

    await browserContext.loginAs(admin)
    const page = await visit(route('agent_access.index'))
    const registered = await page.request.post('/oauth/register', {
      data: { client_name: 'Claude', redirect_uris: [CALLBACK] },
    })
    assert.equal(registered.status(), 201)
    const { client_id: clientId } = (await registered.json()) as { client_id: string }

    const verifier = randomBytes(32).toString('base64url')
    const authorizeUrl = route('agent_oauth.authorize', [], {
      qs: {
        response_type: 'code',
        client_id: clientId,
        redirect_uri: CALLBACK,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        state: 'st-1',
        // ChatGPT asks for offline_access to get a refresh token.
        scope: 'offline_access',
      },
    })
    let callback: URL | null = null
    await browserContext.route(`${CALLBACK}**`, (request) => {
      callback = new URL(request.request().url())
      return request.fulfill({ body: 'ok' })
    })
    const approval = await visit(authorizeUrl)
    await approval.assertVisible(approval.getByRole('heading', { name: 'Connect Claude?' }))
    await approval.getByRole('button', { name: 'Connect', exact: true }).click()
    await approval.waitForURL(`${CALLBACK}**`)
    assert.equal(callback!.searchParams.get('state'), 'st-1')
    const code = callback!.searchParams.get('code')!

    const exchange = async () =>
      approval.request.post('/oauth/token', {
        form: {
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: CALLBACK,
          client_id: clientId,
        },
      })
    const tokenResponse = await exchange()
    assert.equal(tokenResponse.status(), 200)
    const tokens = (await tokenResponse.json()) as { access_token: string }
    // A sign-in code works once.
    const replay = await exchange()
    assert.equal(replay.status(), 400)

    const whoAmI = () =>
      approval.request.post('/mcp', {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          Accept: 'application/json, text/event-stream',
        },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'who_am_i', arguments: {} },
        },
      })
    const called = await whoAmI()
    assert.equal(called.status(), 200)
    assert.include(await called.text(), school.name)

    const settings = await visit(route('agent_access.index'))
    await settings.getByRole('button', { name: 'Disconnect' }).click()
    await settings.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click()
    await settings.assertVisible(settings.getByText('Disconnected Claude.'))
    const afterDisconnect = await whoAmI()
    assert.equal(afterDisconnect.status(), 401)

    // Only administrators can connect during the pilot.
    await browserContext.loginAs(teacher)
    const refused = await visit(authorizeUrl)
    await refused.assertVisible(refused.getByText('only administrators can connect'))
  })
})

test.group('Agent read tools', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('find learners by any phone format, and teachers see only their own learners and lessons', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const adminMembership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { swimYear, term } = await seedSwimYear(school)
    const linked = await seedLinkedLevel(school, { stageNames: ['Starter', 'Improver'] })
    const today = DateTime.now().setZone('Africa/Accra').startOf('day')

    const stages = linked.levelStages
    const teachers: Membership[] = []
    for (const [index, stage] of stages.entries()) {
      const swimmingClass = await SwimmingClassFactory.merge({
        schoolId: school.id,
        termId: term.id,
        levelId: linked.level.id,
        levelStageId: stage.id,
        curriculumClassId: linked.curriculumClasses[index][0].id,
        name: `${stage.name} class`,
      }).create()
      await ClassLesson.create({ swimmingClassId: swimmingClass.id, termId: term.id, date: today })
      const teacher = await joinSchool(
        await UserFactory.apply('completed').create(),
        school,
        RoleName.TEACHER
      )
      await StageInstructor.create({
        schoolId: school.id,
        levelStageId: stage.id,
        membershipId: teacher.id,
        invitationId: null,
        role: ClassInstructorRole.LEAD,
      })
      teachers.push(teacher)
    }
    for (const [firstName, phone, stage] of [
      ['Ama', '+233 24 555 1234', stages[0]],
      ['Kojo', '020 000 9999', stages[1]],
    ] as const) {
      const { signup, enrollment } = await seedEnrolledChild({
        school,
        levelId: linked.level.id,
        swimYearId: swimYear.id,
        termId: term.id,
        firstName,
      })
      await signup.merge({ contactPhone: phone }).save()
      await EnrollmentStage.create({
        enrollmentId: enrollment.id,
        levelStageId: stage.id,
        position: 1,
        status: EnrollmentStageStatus.CURRENT,
        startedAt: DateTime.now().minus({ weeks: 1 }),
        completedAt: null,
      })
    }
    const asMember = (membership: Membership) =>
      Membership.query().where('id', membership.id).preload('roles').firstOrFail()
    const names = (list: Array<{ name?: string; className?: string }>) =>
      list.map((item) => item.name ?? item.className)

    // A local number finds the family saved in international format.
    const byPhone = await findLearners(await asMember(adminMembership), { query: '0245551234' })
    assert.deepEqual(names(byPhone.learners), ['Ama Mensah'])
    assert.deepEqual(byPhone.learners[0].stages, ['Starter'])

    const teacher = await asMember(teachers[0])
    const visible = await findLearners(teacher, {})
    assert.deepEqual(names(visible.learners), ['Ama Mensah'])
    const own = await viewLessons(teacher, {})
    assert.deepEqual(names(own.lessons), ['Starter class'])
    assert.deepEqual(own.lessons[0].learners, ['Ama Mensah'])

    const all = await viewLessons(await asMember(adminMembership), {})
    assert.sameMembers(names(all.lessons), ['Starter class', 'Improver class'])
  })
})

/** A connection for the member, loaded the way the MCP endpoint loads it. */
async function grantFor(membership: Membership) {
  await new AgentAuthService().createTestToken(membership)
  return AgentGrant.query()
    .where('membershipId', membership.id)
    .preload('membership', (memberQuery) => memberQuery.preload('roles').preload('school'))
    .firstOrFail()
}

test.group('Agent write tools', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('assign_stages previews first and runs only once, on a confirmation for the same request', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const membership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { swimYear, term } = await seedSwimYear(school)
    const linked = await seedLinkedLevel(school, { stageNames: ['Starter', 'Improver'] })
    const [starter] = linked.levelStages
    const enrol = (firstName: string) =>
      seedEnrolledChild({
        school,
        levelId: linked.level.id,
        swimYearId: swimYear.id,
        termId: term.id,
        firstName,
      })
    const ama = await enrol('Ama')
    const kojo = await enrol('Kojo')
    await EnrollmentStage.create({
      enrollmentId: kojo.enrollment.id,
      levelStageId: starter.id,
      position: 0,
      status: EnrollmentStageStatus.CURRENT,
      startedAt: null,
      completedAt: null,
    })
    const grant = await grantFor(membership)
    const request = {
      enrolmentIds: [ama.enrollment.id, kojo.enrollment.id],
      throughStage: 'improver',
      reassign: false,
    }
    const amaStages = () =>
      EnrollmentStage.query().where('enrollmentId', ama.enrollment.id).orderBy('position')

    type Item = { learner: string | null; stages: string[] }
    const preview = (await assignStages(grant, request)) as {
      changes: Item[]
      skipped: Item[]
      confirmationId: string
    }
    assert.deepEqual(
      preview.changes.map((item) => [item.learner, item.stages]),
      [['Ama Mensah', ['Starter', 'Improver']]]
    )
    // Kojo already has a stage, and stages are assigned once.
    assert.deepEqual(
      preview.skipped.map((item) => item.learner),
      ['Kojo Mensah']
    )
    assert.lengthOf(await amaStages(), 0)
    const { confirmationId } = preview

    // A confirmation can't run a different request.
    await assert.rejects(
      () => assignStages(grant, { ...request, throughStage: 'Starter' }, confirmationId),
      AgentToolError
    )
    assert.lengthOf(await amaStages(), 0)

    const done = (await assignStages(grant, request, confirmationId)) as { done: Item[] }
    assert.deepEqual(
      done.done.map((item) => item.learner),
      ['Ama Mensah']
    )
    const assigned = await amaStages()
    assert.deepEqual(
      assigned.map((row) => [row.levelStageId, row.status]),
      [
        [linked.levelStages[0].id, EnrollmentStageStatus.CURRENT],
        [linked.levelStages[1].id, EnrollmentStageStatus.UPCOMING],
      ]
    )
    assert.lengthOf(await AgentAction.query().where('tool', 'assign_stages'), 1)

    await assert.rejects(() => assignStages(grant, request, confirmationId), AgentToolError)
    assert.lengthOf(await AgentAction.query().where('tool', 'assign_stages'), 1)
  })

  test('add_plan previews the bill, then puts an imported learner on the plan with stages, once', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const membership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    const { term } = await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    const [firstStage] = await LevelStage.query().where('levelId', level.id).orderBy('position')
    // Like an imported family: a learner on the sign-up, but no plan or invoice.
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Akua Boateng',
      contactEmail: 'akua@example.com',
      contactPhone: '0244000222',
      whatsapp: null,
    })
    const efua = await signup.related('learners').create({
      firstName: 'Efua',
      lastName: 'Boateng',
      dateOfBirth: DateTime.fromISO('2018-02-03'),
      gender: 'Female',
      nationality: 'Ghanaian',
      residentialLocation: 'Accra',
      medicalInfo: 'None',
    })
    const grant = await grantFor(membership)
    const request = {
      learners: [{ learnerId: efua.id, planId: plan.publicId, throughStage: firstStage.name }],
    }

    type Item = { learner: string; stages?: string[]; reason?: string }
    const preview = (await addPlans(grant, request)) as {
      changes: Item[]
      confirmationId: string
    }
    assert.deepEqual(
      preview.changes.map((item) => [item.learner, item.stages]),
      [['Efua Boateng', [firstStage.name]]]
    )
    assert.isNull(await Enrollment.findBy('learnerId', efua.id))
    assert.isNull(await Purchase.findBy('signupId', signup.id))

    await addPlans(grant, request, preview.confirmationId)
    const enrollment = await Enrollment.findByOrFail('learnerId', efua.id)
    assert.equal(enrollment.levelId, level.id)
    const payment = await TermPayment.findByOrFail('enrollmentId', enrollment.id)
    assert.equal(payment.termId, term.id)
    const purchase = await Purchase.findByOrFail('signupId', signup.id)
    assert.equal(purchase.totalAmount, payment.amount)
    assert.isNull(purchase.invoiceSentAt)
    const stages = await EnrollmentStage.query().where('enrollmentId', enrollment.id)
    assert.deepEqual(
      stages.map((row) => row.levelStageId),
      [firstStage.id]
    )

    // The confirmation is spent, and a new preview says she already has this cycle's plan.
    await assert.rejects(() => addPlans(grant, request, preview.confirmationId), AgentToolError)
    const again = (await addPlans(grant, request)) as { changes: Item[]; skipped: Item[] }
    assert.lengthOf(again.changes, 0)
    assert.equal(again.skipped[0].reason, `Already has a plan for ${term.name}.`)
    assert.lengthOf(await TermPayment.query().where('enrollmentId', enrollment.id), 1)
  })

  test('pause, resume and withdraw preview first; withdrawing drops upcoming lessons only', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const membership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { swimYear, term } = await seedSwimYear(school)
    const linked = await seedLinkedLevel(school, { stageNames: ['Starter'] })
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: linked.level.id,
      levelStageId: linked.levelStages[0].id,
      curriculumClassId: linked.curriculumClasses[0][0].id,
    }).create()
    const today = DateTime.now().setZone('Africa/Accra').startOf('day')
    const [past, upcoming] = await Promise.all(
      [-7, 7].map((days) =>
        ClassLesson.create({
          swimmingClassId: swimmingClass.id,
          termId: term.id,
          date: today.plus({ days }),
        })
      )
    )
    const { learner, enrollment } = await seedEnrolledChild({
      school,
      levelId: linked.level.id,
      swimYearId: swimYear.id,
      termId: term.id,
      firstName: 'Ama',
    })
    await enrollment.related('lessons').attach([past.id, upcoming.id])
    const grant = await grantFor(membership)
    type Preview = { changes: Array<Record<string, unknown>>; confirmationId: string }

    const pauseRequest = {
      enrolmentIds: [enrollment.id],
      resumeOn: today.plus({ days: 30 }).toISODate()!,
    }
    const pause = (await pauseLearners(grant, pauseRequest)) as Preview
    await enrollment.refresh()
    assert.isNull(enrollment.pausedAt)
    await pauseLearners(grant, pauseRequest, pause.confirmationId)
    await enrollment.refresh()
    assert.isNotNull(enrollment.pausedAt)
    assert.equal(enrollment.resumeOn?.toISODate(), pauseRequest.resumeOn)

    const resume = (await resumeLearners(grant, { enrolmentIds: [enrollment.id] })) as Preview
    await resumeLearners(grant, { enrolmentIds: [enrollment.id] }, resume.confirmationId)
    await enrollment.refresh()
    assert.isNull(enrollment.pausedAt)

    const withdrawRequest = { learnerIds: [learner.id], reason: 'Moving away' }
    const withdraw = (await withdrawLearners(grant, withdrawRequest)) as Preview
    assert.equal(withdraw.changes[0].upcomingLessonsRemoved, 1)
    const beforeWithdraw = await Learner.findOrFail(learner.id)
    assert.isNull(beforeWithdraw.offboardedAt)
    await withdrawLearners(grant, withdrawRequest, withdraw.confirmationId)
    await enrollment.refresh()
    assert.equal(enrollment.status, EnrollmentStatus.WITHDRAWN)
    const booked = await enrollment.related('lessons').query()
    assert.deepEqual(
      booked.map((lesson) => lesson.id),
      [past.id]
    )
    const logged = await AgentAction.query().orderBy('id')
    assert.deepEqual(
      logged.map((row) => row.tool),
      ['pause_learner', 'resume_learner', 'withdraw_learner']
    )
  })

  test('review_lesson_plan sends a submitted plan back with a note, and skips taught lessons', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const membership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { term } = await seedSwimYear(school)
    const linked = await seedLinkedLevel(school, { stageNames: ['Starter'] })
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: linked.level.id,
      levelStageId: linked.levelStages[0].id,
      curriculumClassId: linked.curriculumClasses[0][0].id,
    }).create()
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
    const today = DateTime.now().setZone('Africa/Accra').startOf('day')
    const planned = async (days: number) => {
      const lesson = await ClassLesson.create({
        swimmingClassId: swimmingClass.id,
        termId: term.id,
        date: today.plus({ days }),
      })
      await LessonActivity.create({
        classLessonId: lesson.id,
        schoolActivityId: drill.id,
        position: 1,
      })
      await lesson.merge({ planStatus: LessonPlanStatus.SUBMITTED }).save()
      return lesson
    }
    const upcoming = await planned(3)
    const taught = await planned(-3)
    const grant = await grantFor(membership)
    const request = {
      reviews: [
        { lessonId: upcoming.id, decision: 'send_back' as const, note: 'Add a cool-down.' },
        { lessonId: taught.id, decision: 'approve' as const },
      ],
    }

    type Item = { lessonId?: unknown; reason?: string }
    const preview = (await reviewLessonPlans(grant, request)) as {
      changes: Item[]
      skipped: Item[]
      confirmationId: string
    }
    assert.deepEqual(
      preview.changes.map((item) => item.lessonId),
      [upcoming.id]
    )
    assert.equal(preview.skipped[0].reason, 'This lesson has already been taught.')
    await upcoming.refresh()
    assert.equal(upcoming.planStatus, LessonPlanStatus.SUBMITTED)

    await reviewLessonPlans(grant, request, preview.confirmationId)
    await upcoming.refresh()
    assert.equal(upcoming.planStatus, LessonPlanStatus.DRAFT)
    assert.equal(upcoming.planReviewNote, 'Add a cool-down.')
    const log = await LessonPlanReview.query().where('classLessonId', upcoming.id)
    assert.deepEqual(
      log.map((row) => [row.action, row.note]),
      [['sent_back', 'Add a cool-down.']]
    )
    await taught.refresh()
    assert.equal(taught.planStatus, LessonPlanStatus.SUBMITTED)
  })

  test('sign_up_learner signs a family up on a plan with stages, then refuses the same family again', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const membership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    const [firstStage] = await LevelStage.query().where('levelId', level.id).orderBy('position')
    const grant = await grantFor(membership)
    const request = {
      contactName: 'Ama Mensah',
      contactEmail: 'ama@example.com',
      contactPhone: '+233 24 555 9876',
      learners: [
        {
          firstName: 'Kofi',
          lastName: 'Mensah',
          gender: 'Male' as const,
          dateOfBirth: '2018-03-01',
          planId: plan.publicId,
          throughStage: firstStage.name,
        },
      ],
    }

    const preview = (await signUpLearners(grant, request)) as {
      placeholders: string[]
      confirmationId: string
    }
    assert.include(preview.placeholders, 'Kofi Mensah: medical information')
    assert.notInclude(preview.placeholders, 'Kofi Mensah: nationality')
    assert.isNull(await Signup.findBy('contactEmail', 'ama@example.com'))

    await signUpLearners(grant, request, preview.confirmationId)
    const signup = await Signup.query()
      .where('contactEmail', 'ama@example.com')
      .preload('learners')
      .firstOrFail()
    const [kofi] = signup.learners
    assert.equal(kofi.dateOfBirth.toISODate(), '2018-03-01')
    assert.equal(kofi.nationality, 'Ghanaian')
    const enrollment = await Enrollment.findByOrFail('learnerId', kofi.id)
    assert.equal(enrollment.levelId, level.id)
    const purchase = await Purchase.findByOrFail('signupId', signup.id)
    assert.isNull(purchase.invoiceSentAt)
    const stages = await EnrollmentStage.query().where('enrollmentId', enrollment.id)
    assert.deepEqual(
      stages.map((row) => row.levelStageId),
      [firstStage.id]
    )

    // A sign-up needs a real date of birth, not the import's 1900 placeholder.
    await assert.rejects(
      () =>
        signUpLearners(grant, {
          ...request,
          contactEmail: 'new@example.com',
          contactPhone: '0207770000',
          learners: [{ ...request.learners[0], dateOfBirth: '1900-01-01' }],
        }),
      /date of birth is required/
    )

    // The same phone in another format is the same family.
    await assert.rejects(
      () =>
        signUpLearners(grant, {
          ...request,
          contactEmail: 'other@example.com',
          contactPhone: '0245559876',
        }),
      /already signed up/
    )
  })

  test('week_ahead lists families with placeholder details, and update_family fills them in once', async ({
    assert,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    const membership = await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    const { level } = await seedCurriculum({ organisationId: school.organisationId })
    await putLevelsOnSale(school.organisationId)
    await seedSwimYear(school)
    const plan = await Plan.query().where('levelId', level.id).firstOrFail()
    const grant = await grantFor(membership)
    const family = (name: string, phone: string, email: string, first: string) => ({
      contactName: name,
      contactEmail: email,
      contactPhone: phone,
      learners: [
        {
          firstName: first,
          lastName: 'Ansah',
          gender: 'Female' as const,
          dateOfBirth: '2017-01-01',
          planId: plan.publicId,
        },
      ],
    })
    for (const request of [
      family('TBC (Ansah family)', '0200000001', 'tbc.ansah@example.com', 'Efua'),
      family('Kwame Ansah', '0241112222', 'kwame@gmail.com', 'Adjoa'),
    ]) {
      const preview = (await signUpLearners(grant, request)) as { confirmationId: string }
      await signUpLearners(grant, request, preview.confirmationId)
    }
    const placeholder = await Signup.query()
      .where('contactEmail', 'tbc.ansah@example.com')
      .preload('learners')
      .firstOrFail()
    // Imported learners get a 1900 placeholder date of birth, shown as Age unknown.
    await Learner.query()
      .where('id', placeholder.learners[0].id)
      .update({ date_of_birth: '1900-01-01' })
    const other = await Signup.query()
      .where('contactEmail', 'kwame@gmail.com')
      .preload('learners')
      .firstOrFail()

    const before = (await weekAhead(membership, {})) as any
    const listed = before.familiesWithMissingDetails.families.find(
      (row: any) => row.signupId === placeholder.id
    )
    assert.deepEqual(listed.missing, ['parent name', 'email'])
    assert.include(listed.learners[0].missing, 'date of birth')
    assert.include(
      before.learnersWithoutStages.learners.map((row: any) => row.name),
      'Efua Ansah'
    )

    const request = {
      families: [
        {
          signupId: placeholder.id,
          contact: { contactName: 'Akua Ansah', contactEmail: 'Akua.Ansah@gmail.com' },
          learners: [
            {
              learnerId: placeholder.learners[0].id,
              dateOfBirth: '2017-05-02',
              nationality: 'Ghanaian',
            },
            // Adjoa belongs to the other Ansah family, so this family's change is refused.
          ],
        },
        {
          signupId: other.id,
          learners: [{ learnerId: placeholder.learners[0].id, firstName: 'X' }],
        },
      ],
    }
    const preview = (await updateFamilies(grant, request)) as any
    assert.deepEqual(preview.changes[0].contact['parent name'], {
      from: 'TBC (Ansah family)',
      to: 'Akua Ansah',
    })
    assert.deepEqual(Object.keys(preview.changes[0].learners[0].changes), ['date of birth'])
    assert.match(preview.skipped[0].reason, /not on this family/)
    await placeholder.refresh()
    assert.equal(placeholder.contactName, 'TBC (Ansah family)')

    await updateFamilies(grant, request, preview.confirmationId)
    await placeholder.refresh()
    const efua = await Learner.findOrFail(placeholder.learners[0].id)
    assert.equal(placeholder.contactName, 'Akua Ansah')
    assert.equal(placeholder.contactEmail, 'akua.ansah@gmail.com')
    assert.equal(efua.dateOfBirth.toISODate(), '2017-05-02')
    const adjoa = await Learner.findOrFail(other.learners[0].id)
    assert.equal(adjoa.firstName, 'Adjoa')
    const after = (await weekAhead(membership, {})) as any
    // Where they live and medical information were never given, so those are still missing.
    const still = after.familiesWithMissingDetails.families.find(
      (row: any) => row.signupId === placeholder.id
    )
    assert.deepEqual(still.missing, [])
    assert.deepEqual(still.learners[0].missing, ['where they live', 'medical information'])
    await assert.rejects(
      () => updateFamilies(grant, request, preview.confirmationId),
      /already used/
    )
    const action = await AgentAction.query().where('tool', 'update_family').firstOrFail()
    assert.include(action.summary, 'Akua Ansah')
  })
})
