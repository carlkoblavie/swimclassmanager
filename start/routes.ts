/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'

router
  .get('/', ({ auth, response }) => {
    if (auth.user) {
      return response.redirect().toRoute('home')
    }

    return response.redirect('/signup')
  })
  .as('landing')

router
  .get('/dashboard', [controllers.Home, 'index'])
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .as('home')

router
  .get('/release', [controllers.Release, 'index'])
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .as('release.index')

router
  .get('/docs', [controllers.Docs, 'index'])
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .as('docs.index')

router
  .group(() => {
    router.get('login', [controllers.Sessions, 'create']).as('sign_in_links.create')
    router.post('login', [controllers.Sessions, 'store'])
    router.post('login/magic-link', [controllers.SignInLinks, 'store'])
    router.get('signup', [controllers.AccountRegistrations, 'create'])
    router.post('signup', [controllers.AccountRegistrations, 'store'])
  })
  .use(middleware.guest())

// Agent access: an AI assistant connects over MCP after the member approves it with OAuth.
router
  .get('.well-known/oauth-protected-resource', [controllers.AgentOauth, 'protectedResource'])
  .as('agent_oauth.protected_resource')
router
  .get('.well-known/oauth-protected-resource/mcp', [controllers.AgentOauth, 'protectedResource'])
  .as('agent_oauth.protected_resource_mcp')
router
  .get('.well-known/oauth-authorization-server', [controllers.AgentOauth, 'authorizationServer'])
  .as('agent_oauth.authorization_server')
router.post('oauth/register', [controllers.AgentOauth, 'register']).as('agent_oauth.register')
router.post('oauth/token', [controllers.AgentOauth, 'token']).as('agent_oauth.token')
router.get('oauth/authorize', [controllers.AgentOauth, 'authorize']).as('agent_oauth.authorize')
router
  .post('oauth/authorize', [controllers.AgentOauth, 'decide'])
  .as('agent_oauth.decide')
  .use(middleware.auth())
router.any('mcp', [controllers.AgentMcp, 'handle']).as('agent.mcp')

// Signed sign-in and reset links also work for a signed-in member, who requests a reset from the sidebar.
router.get('auth/verify', [controllers.Sessions, 'store']).as('auth.verify')

router
  .group(() => {
    router.get('complete-profile', [controllers.Accounts, 'edit'])
    router.patch('complete-profile', [controllers.Accounts, 'update'])
    router.get('account/password', [controllers.AccountPasswords, 'edit'])
    router.patch('account/password', [controllers.AccountPasswords, 'update'])
    router
      .post('account/password/link', [controllers.AccountPasswords, 'request'])
      .as('account_passwords.request')
    router.post('logout', [controllers.Sessions, 'destroy'])
  })
  .use(middleware.auth())

router
  .group(() => {
    router.get('schools/create', [controllers.Schools, 'create'])
    router.post('schools', [controllers.Schools, 'store'])
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())

router
  .patch('active-school', [controllers.ActiveSchools, 'update'])
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())

router
  .group(() => {
    router.get('members', [controllers.Members, 'index']).as('members.index')
    router
      .post('members/:id/disable', [controllers.Members, 'disable'])
      .as('members.disable')
      .where('id', router.matchers.number())
    router
      .post('members/:id/enable', [controllers.Members, 'enable'])
      .as('members.enable')
      .where('id', router.matchers.number())
    router.get('invitations/create', [controllers.Invitations, 'create'])
    router.post('invitations', [controllers.Invitations, 'store'])
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('invitation.create'))

// Accept an invitation — open link, the token is the authority.
router.get('invitations/:token', [controllers.Memberships, 'store'])

// Public learn-to-swim sign-up — no auth, school resolved by organisation + school slugs.
router
  .group(() => {
    router.get('register/:organisationSlug/:schoolSlug', [controllers.Signups, 'create'])
    router.post('register/:organisationSlug/:schoolSlug', [controllers.Signups, 'store'])
  })
  .where('organisationSlug', router.matchers.slug())
  .where('schoolSlug', router.matchers.slug())

// Public customer purchase API (JSON) — a school's available levels (plans)
// grouped by program, priced with the school's fee, plus the current swim year.
router
  .group(() => {
    router.get('api/register/:organisationSlug/:schoolSlug/plans', [
      controllers.CustomerPlans,
      'index',
    ])
    router
      .post('api/register/:organisationSlug/:schoolSlug/purchases', [
        controllers.CustomerPurchases,
        'store',
      ])
      .as('customer_purchases.store')
    router
      .get('api/register/:organisationSlug/:schoolSlug/purchases/verify', [
        controllers.CustomerPurchases,
        'verify',
      ])
      .as('customer_purchases.verify')
    router
      .get('api/register/:organisationSlug/:schoolSlug/programs/:programId/levels', [
        controllers.CustomerPlans,
        'show',
      ])
      .where('programId', router.matchers.uuid())
  })
  .where('organisationSlug', router.matchers.slug())
  .where('schoolSlug', router.matchers.slug())

// Programmatic account creation (JSON) — public self-serve, same flow as the
// web signup. CSRF-exempt via the /api prefix in config/shield.ts.
router.post('api/accounts', [controllers.AccountRegistrations, 'storeApi']).as('api.accounts.store')
router
  .post('api/paystack/webhook', [controllers.PaystackWebhooks, 'store'])
  .as('paystack_webhooks.store')

// Admin sign-ups list — active-school scoped, permission-gated.
router
  .group(() => {
    router.get('signups', [controllers.Signups, 'index'])
    // Staff sign a learner up the same way the public website registers one.
    router.post('signups', [controllers.Signups, 'register']).as('signups.register')
    router.get('signups/import', [controllers.SignupImports, 'create']).as('signup_imports.create')
    router.post('signups/import', [controllers.SignupImports, 'store']).as('signup_imports.store')
    router
      .patch('signups/:id', [controllers.Signups, 'update'])
      .where('id', router.matchers.number())
      .as('signups.update')
    // Putting learners already on a sign-up (such as imported ones) on a plan.
    router
      .post('signups/:id/plans', [controllers.Signups, 'addPlans'])
      .where('id', router.matchers.number())
      .as('signups.add_plans')
    // Correcting details after sign-up: the parent's contact, and each learner.
    router
      .patch('signups/:id/contact', [controllers.Signups, 'updateContact'])
      .where('id', router.matchers.number())
      .as('signups.update_contact')
    router
      .patch('signups/learners/:id', [controllers.Learners, 'update'])
      .where('id', router.matchers.number())
      .as('learners.update')
    // Offboarding takes a learner out of the school, so only administrators can do or undo it.
    router
      .post('signups/learners/:id/offboard', [controllers.Learners, 'offboard'])
      .where('id', router.matchers.number())
      .as('learners.offboard')
      .use(middleware.authorize('learner.offboard'))
    router
      .post('signups/:id/withdraw', [controllers.Signups, 'withdraw'])
      .where('id', router.matchers.number())
      .as('signups.withdraw')
      .use(middleware.authorize('learner.offboard'))
    router
      .delete('signups/learners/:id/offboard', [controllers.Learners, 'undoOffboarding'])
      .where('id', router.matchers.number())
      .as('learners.undo_offboard')
      .use(middleware.authorize('learner.offboard'))
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('signup.view'))

// Finance — who owes what per cycle, and how parents pay. Administrators only.
router
  .group(() => {
    router.get('finance', [controllers.Finance, 'index']).as('finance.index')
    router
      .get('finance/defaulters.csv', [controllers.Finance, 'defaulters'])
      .as('finance.defaulters')
    router
      .patch('finance/payment-instructions', [controllers.Finance, 'updatePaymentInstructions'])
      .as('finance.payment_instructions')
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('finance.view'))

// Learner placement into active classes.
router
  .group(() => {
    router.get('enrolment', [controllers.Enrolments, 'index']).as('enrolment.index')
    router
      .get('learners/:id', [controllers.Learners, 'show'])
      .as('learners.show')
      .where('id', router.matchers.number())
    router
      .post('enrolment/place', [controllers.Enrolments, 'place'])
      .as('enrolment.place')
      .use(middleware.authorize('enrolment.place'))
    router
      .post('enrolment/withdraw', [controllers.Enrolments, 'withdraw'])
      .as('enrolment.withdraw')
      .use(middleware.authorize('enrolment.withdraw'))
    router
      .post('enrolment/pause', [controllers.Enrolments, 'pause'])
      .as('enrolment.pause')
      .use(middleware.authorize('enrolment.pause'))
    router
      .post('enrolment/resume', [controllers.Enrolments, 'resume'])
      .as('enrolment.resume')
      .use(middleware.authorize('enrolment.pause'))
    router
      .post('enrolment/stages', [controllers.Enrolments, 'assignStages'])
      .as('enrolment.assign_stages')
      .use(middleware.authorize('enrolment.place'))
    router
      .post('enrolment/stages/remove', [controllers.Enrolments, 'removeStages'])
      .as('enrolment.remove_stages')
      .use(middleware.authorize('enrolment.place'))
    router
      .post('enrolment/advance', [controllers.Enrolments, 'advanceStage'])
      .as('enrolment.advance_stage')
      .use(middleware.authorize('enrolment.place'))
    // A plan bought mid-cycle starts in the next cycle instead, with its payment.
    router
      .patch('enrollment-plans/:id/cycle', [controllers.EnrollmentPlanCycles, 'update'])
      .as('enrollment_plans.move_cycle')
      .where('id', router.matchers.number())
      .use(middleware.authorize('enrolment.place'))
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('enrolment.view'))

// Swim programs — curriculum management plus stage staffing (Admin/Head Coach).
// The index also opens read-only to anyone who schedules lessons (lead
// instructors schedule their stages there). Also per-level availability (prices live on Plans).
router
  .group(() => {
    router
      .resource('programs', controllers.Programs)
      .where('id', router.matchers.number())
      // Program and Level pages open read-only in the tree for anyone who schedules lessons.
      .use(['index', 'show'], middleware.authorize(['program.manage', 'lesson.generate']))
      .use(['create', 'store', 'edit', 'update', 'destroy'], middleware.authorize('program.manage'))

    router
      .get('levels/:id', [controllers.Levels, 'show'])
      .where('id', router.matchers.number())
      .use(middleware.authorize(['program.manage', 'lesson.generate']))

    router
      .patch('levels/:id/settings', [controllers.LevelSettings, 'update'])
      .use(middleware.authorize('program.manage'))

    // A school's lead and supporting instructors for a Level: every stage, class and lesson
    // in it follows.
    router
      .patch('levels/:id/instructors', [controllers.LevelInstructors, 'update'])
      .as('level_instructors.update')
      .where('id', router.matchers.number())
      .use(middleware.authorize('program.manage'))

    router
      .put('levels/:id/curriculum', [controllers.LevelCurricula, 'update'])
      .as('level_curricula.update')
      .where('id', router.matchers.number())
      .use(middleware.authorize('program.manage'))
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())

// Plans — everything sold on the website (price, lessons per cycle, the cohort
// Level it gives access to), with per-school price and availability.
router
  .group(() => {
    router
      .resource('plans', controllers.Plans)
      .except(['show'])
      .where('id', router.matchers.number())
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('program.manage'))

// School settings — swim years and terms, age groups and lesson phases, managed by Admin/Head Coach.
router
  .group(() => {
    router
      .resource('swim-years', controllers.SwimYears)
      .only(['index', 'store', 'update', 'destroy'])
      .where('id', router.matchers.number())

    router
      .resource('age-groups', controllers.SchoolAgeGroups)
      .only(['store', 'update', 'destroy'])
      .as('school_age_groups')
      .where('id', router.matchers.number())

    router.post('lesson-phases', [controllers.LessonPhases, 'store']).as('lesson_phases.store')
    router
      .patch('lesson-phases/:id', [controllers.LessonPhases, 'update'])
      .as('lesson_phases.update')
      .where('id', router.matchers.number())
    router
      .post('lesson-phases/:id/move', [controllers.LessonPhases, 'move'])
      .as('lesson_phases.move')
      .where('id', router.matchers.number())
  })
  .prefix('settings')
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('settings.manage'))

router
  .group(() => {
    router.get('agent-access', [controllers.AgentAccess, 'index']).as('agent_access.index')
    router
      .post('agent-access/:id/revoke', [controllers.AgentAccess, 'revoke'])
      .as('agent_access.revoke')
      .where('id', router.matchers.number())
  })
  .prefix('settings')
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('agent.connect'))

// Curriculum banks — school-managed bank content used by stages and lesson planning.
router
  .group(() => {
    router
      .resource('skill-bank', controllers.SkillBankSkills)
      .only(['index', 'store', 'update', 'destroy'])
      .as('skill_bank')
      .where('id', router.matchers.number())

    router
      .post('skill-bank/:id/unarchive', [controllers.SkillBankSkills, 'unarchive'])
      .as('skill_bank.unarchive')
      .where('id', router.matchers.number())

    router
      .resource('bank-packs', controllers.BankPacks)
      .only(['index', 'update'])
      .as('bank_packs')
      .where('id', router.matchers.number())

    router
      .resource('skill-bank-families', controllers.SkillBankFamilies)
      .only(['store', 'update', 'destroy'])
      .as('skill_bank_families')
      .where('id', router.matchers.number())

    router
      .resource('activity-bank', controllers.ActivityBankActivities)
      .only(['index', 'store', 'update', 'destroy'])
      .as('activity_bank')
      .where('id', router.matchers.number())

    router
      .resource('activity-bank-categories', controllers.ActivityBankCategories)
      .only(['store', 'update', 'destroy'])
      .as('activity_bank_categories')
      .where('id', router.matchers.number())

    router
      .resource('activity-bank-tags', controllers.ActivityBankTags)
      .only(['store', 'update', 'destroy'])
      .as('activity_bank_tags')
      .where('id', router.matchers.number())
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('program.manage'))

// Curricula — organisation-owned curricula with stages and library classes.
router
  .group(() => {
    router
      .resource('curriculum', controllers.Curricula)
      .only(['index', 'store', 'show', 'update', 'destroy'])
      .as('curricula')
      .where('id', router.matchers.number())

    router
      .post('curriculum/:curriculumId/stages', [controllers.CurriculumStages, 'store'])
      .as('curriculum_stages.store')
      .where('curriculumId', router.matchers.number())
    router
      .resource('curriculum-stages', controllers.CurriculumStages)
      .only(['show', 'update', 'destroy'])
      .as('curriculum_stages')
      .where('id', router.matchers.number())

    router
      .post('curriculum-stages/:stageId/skills', [controllers.CurriculumStageSkills, 'store'])
      .as('curriculum_stage_skills.store')
      .where('stageId', router.matchers.number())
    router
      .delete('curriculum-stages/:stageId/skills/:id', [
        controllers.CurriculumStageSkills,
        'destroy',
      ])
      .as('curriculum_stage_skills.destroy')
      .where('stageId', router.matchers.number())
      .where('id', router.matchers.number())

    router
      .post('curriculum-stages/:stageId/placements', [controllers.CurriculumPlacements, 'store'])
      .as('curriculum_placements.store')
      .where('stageId', router.matchers.number())
    router
      .resource('curriculum-placements', controllers.CurriculumPlacements)
      .only(['show', 'update', 'destroy'])
      .as('curriculum_placements')
      .where('id', router.matchers.number())

    router
      .resource('curriculum-classes', controllers.CurriculumClasses)
      .only(['index', 'show', 'store', 'update', 'destroy'])
      .as('curriculum_classes')
      .where('id', router.matchers.number())

    router
      .post('curriculum-classes/:classId/goals', [controllers.CurriculumClassGoals, 'store'])
      .as('curriculum_class_goals.store')
      .where('classId', router.matchers.number())
    router
      .resource('curriculum-class-goals', controllers.CurriculumClassGoals)
      .only(['update', 'destroy'])
      .as('curriculum_class_goals')
      .where('id', router.matchers.number())

    router
      .post('curriculum-classes/:classId/skills', [controllers.CurriculumClassSkills, 'store'])
      .as('curriculum_class_skills.store')
      .where('classId', router.matchers.number())
    router
      .delete('curriculum-classes/:classId/skills/:id', [
        controllers.CurriculumClassSkills,
        'destroy',
      ])
      .as('curriculum_class_skills.destroy')
      .where('classId', router.matchers.number())
      .where('id', router.matchers.number())

    router
      .post('curriculum-classes/:classId/prerequisites', [
        controllers.CurriculumClassPrerequisites,
        'store',
      ])
      .as('curriculum_class_prerequisites.store')
      .where('classId', router.matchers.number())
    router
      .delete('curriculum-classes/:classId/prerequisites/:id', [
        controllers.CurriculumClassPrerequisites,
        'destroy',
      ])
      .as('curriculum_class_prerequisites.destroy')
      .where('classId', router.matchers.number())
      .where('id', router.matchers.number())
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
  .use(middleware.authorize('curriculum.manage'))

// Swimming classes — instances created by scheduling a curriculum class's lessons.
router
  .group(() => {
    router
      .resource('classes', controllers.SwimmingClasses)
      .only(['index', 'show'])
      .as('swimming_classes')
      .where('id', router.matchers.number())
      .use(['index', 'show'], middleware.authorize('class.view'))

    router
      .post('classes/:id/lessons', [controllers.ClassLessons, 'store'])
      .as('class_lessons.store')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.generate'))

    router
      .get('lessons', [controllers.LessonSchedules, 'index'])
      .as('lessons.index')
      .use(middleware.authorize('class.view'))

    router
      .post('lessons', [controllers.LessonSchedules, 'store'])
      .as('lessons.store')
      .use(middleware.authorize('lesson.generate'))

    router
      .patch('class-lessons/:id', [controllers.ClassLessons, 'update'])
      .as('class_lessons.update')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.edit'))

    router
      .patch('class-lessons/:id/activities', [controllers.ClassLessons, 'updateActivities'])
      .as('class_lessons.activities_update')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.activities.manage'))

    router
      .post('class-lessons/:id/copy-activities', [controllers.ClassLessons, 'copyActivities'])
      .as('class_lessons.copy_activities')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.activities.manage'))

    router
      .patch('class-lessons/:id/plan', [controllers.ClassLessons, 'updatePlan'])
      .as('class_lessons.update_plan')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.edit'))

    router
      .post('class-lessons/:id/plan/submit', [controllers.ClassLessons, 'submitPlan'])
      .as('class_lessons.submit_plan')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.activities.manage'))

    router
      .post('class-lessons/:id/plan/approve', [controllers.ClassLessons, 'approvePlan'])
      .as('class_lessons.approve_plan')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.review'))

    router
      .post('class-lessons/:id/plan/send-back', [controllers.ClassLessons, 'sendBackPlan'])
      .as('class_lessons.send_back_plan')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.review'))

    router
      .post('class-lessons/:id/debrief', [controllers.ClassLessons, 'saveDebrief'])
      .as('class_lessons.debrief')
      .where('id', router.matchers.number())
      .use(middleware.authorize('lesson.debrief'))

    router
      .delete('class-lessons/:id', [controllers.ClassLessons, 'destroy'])
      .as('class_lessons.destroy')
      .where('id', router.matchers.number())
      .use(middleware.authorize('class.manage'))

    // Scheduling children onto lessons, within their plan for each lesson's cycle.
    router
      .post('class-lessons/:id/bookings', [controllers.LessonBookings, 'store'])
      .as('lesson_bookings.store')
      .where('id', router.matchers.number())
      .use(middleware.authorize('enrolment.place'))
    router
      .delete('class-lessons/:id/bookings/:enrollmentId', [controllers.LessonBookings, 'destroy'])
      .as('lesson_bookings.destroy')
      .where('id', router.matchers.number())
      .where('enrollmentId', router.matchers.number())
      .use(middleware.authorize('enrolment.place'))
    router
      .post('classes/:id/slot-bookings', [controllers.LessonBookings, 'storeSlot'])
      .as('lesson_bookings.store_slot')
      .where('id', router.matchers.number())
      .use(middleware.authorize('enrolment.place'))

    router
      .get('class-lessons/:id/attendance', [controllers.Attendance, 'show'])
      .as('attendance.show')
      .where('id', router.matchers.number())
      .use(middleware.authorize('attendance.take'))
    router
      .post('class-lessons/:id/attendance', [controllers.Attendance, 'save'])
      .as('attendance.save')
      .where('id', router.matchers.number())
      .use(middleware.authorize('attendance.take'))

    router
      .get('dashboard/lessons/:id/plan', [controllers.Home, 'lessonPlan'])
      .as('home.lesson_plan')
      .where('id', router.matchers.number())
      .use(middleware.authorize('class.view'))

    // The dashboard's learner panel: each role writes only its own part.
    router
      .get('dashboard/learners/:id', [controllers.LearnerProgress, 'show'])
      .as('learner_progress.show')
      .where('id', router.matchers.number())
      .use(middleware.authorize('class.view'))
    router
      .post('dashboard/learners/:id/reflections', [controllers.LearnerProgress, 'saveReflection'])
      .as('learner_progress.reflection')
      .where('id', router.matchers.number())
      .use(middleware.authorize('learner.reflect'))
    router
      .post('dashboard/learners/:id/comment', [controllers.LearnerProgress, 'saveComment'])
      .as('learner_progress.comment')
      .where('id', router.matchers.number())
      .use(middleware.authorize('learner.comment'))
    router
      .post('dashboard/learners/:id/assessment', [controllers.LearnerProgress, 'submitAssessment'])
      .as('learner_progress.assessment')
      .where('id', router.matchers.number())
      .use(middleware.authorize('learner.assess'))
    router
      .post('dashboard/learners/:id/placement', [controllers.LearnerProgress, 'confirmPlacement'])
      .as('learner_progress.placement')
      .where('id', router.matchers.number())
      .use(middleware.authorize('learner.place'))
    router
      .post('dashboard/learners/:id/follow-ups', [controllers.LearnerProgress, 'sendFollowUp'])
      .as('learner_progress.follow_up')
      .where('id', router.matchers.number())
      .use(middleware.authorize('parent.follow_up'))
    router
      .post('incident-reports', [controllers.IncidentReports, 'store'])
      .as('incident_reports.store')
      .use(middleware.authorize('incident.report'))
    router
      .post('incident-reports/:id/review', [controllers.IncidentReports, 'review'])
      .as('incident_reports.review')
      .where('id', router.matchers.number())
      .use(middleware.authorize('incident.review'))
  })
  .use(middleware.auth())
  .use(middleware.forcePasswordChange())
  .use(middleware.completeProfile())
  .use(middleware.activeSchool())
