/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  landing: typeof routes['landing']
  home: typeof routes['home'] & {
    lessonPlan: typeof routes['home.lesson_plan']
  }
  release: {
    index: typeof routes['release.index']
  }
  docs: {
    index: typeof routes['docs.index']
  }
  signInLinks: {
    create: typeof routes['sign_in_links.create']
    store: typeof routes['sign_in_links.store']
  }
  sessions: {
    store: typeof routes['sessions.store']
    destroy: typeof routes['sessions.destroy']
  }
  accountRegistrations: {
    create: typeof routes['account_registrations.create']
    store: typeof routes['account_registrations.store']
  }
  agentOauth: {
    protectedResource: typeof routes['agent_oauth.protected_resource']
    protectedResourceMcp: typeof routes['agent_oauth.protected_resource_mcp']
    authorizationServer: typeof routes['agent_oauth.authorization_server']
    register: typeof routes['agent_oauth.register']
    token: typeof routes['agent_oauth.token']
    authorize: typeof routes['agent_oauth.authorize']
    decide: typeof routes['agent_oauth.decide']
  }
  agent: {
    mcp: typeof routes['agent.mcp']
  }
  auth: {
    verify: typeof routes['auth.verify']
  }
  accounts: {
    edit: typeof routes['accounts.edit']
    update: typeof routes['accounts.update']
  }
  accountPasswords: {
    edit: typeof routes['account_passwords.edit']
    update: typeof routes['account_passwords.update']
    request: typeof routes['account_passwords.request']
  }
  schools: {
    create: typeof routes['schools.create']
    store: typeof routes['schools.store']
  }
  activeSchools: {
    update: typeof routes['active_schools.update']
  }
  members: {
    index: typeof routes['members.index']
    disable: typeof routes['members.disable']
    enable: typeof routes['members.enable']
  }
  invitations: {
    create: typeof routes['invitations.create']
    store: typeof routes['invitations.store']
  }
  memberships: {
    store: typeof routes['memberships.store']
  }
  signups: {
    create: typeof routes['signups.create']
    store: typeof routes['signups.store']
    index: typeof routes['signups.index']
    register: typeof routes['signups.register']
    update: typeof routes['signups.update']
    addPlans: typeof routes['signups.add_plans']
    updateContact: typeof routes['signups.update_contact']
    withdraw: typeof routes['signups.withdraw']
  }
  customerPlans: {
    index: typeof routes['customer_plans.index']
    show: typeof routes['customer_plans.show']
  }
  customerPurchases: {
    store: typeof routes['customer_purchases.store']
    verify: typeof routes['customer_purchases.verify']
  }
  api: {
    accounts: {
      store: typeof routes['api.accounts.store']
    }
  }
  paystackWebhooks: {
    store: typeof routes['paystack_webhooks.store']
  }
  signupImports: {
    create: typeof routes['signup_imports.create']
    store: typeof routes['signup_imports.store']
  }
  learners: {
    update: typeof routes['learners.update']
    offboard: typeof routes['learners.offboard']
    undoOffboard: typeof routes['learners.undo_offboard']
    show: typeof routes['learners.show']
  }
  finance: {
    index: typeof routes['finance.index']
    defaulters: typeof routes['finance.defaulters']
    paymentInstructions: typeof routes['finance.payment_instructions']
  }
  enrolment: {
    index: typeof routes['enrolment.index']
    place: typeof routes['enrolment.place']
    withdraw: typeof routes['enrolment.withdraw']
    pause: typeof routes['enrolment.pause']
    resume: typeof routes['enrolment.resume']
    assignStages: typeof routes['enrolment.assign_stages']
    removeStages: typeof routes['enrolment.remove_stages']
    advanceStage: typeof routes['enrolment.advance_stage']
  }
  enrollmentPlans: {
    moveCycle: typeof routes['enrollment_plans.move_cycle']
  }
  programs: {
    index: typeof routes['programs.index']
    create: typeof routes['programs.create']
    store: typeof routes['programs.store']
    show: typeof routes['programs.show']
    edit: typeof routes['programs.edit']
    update: typeof routes['programs.update']
    destroy: typeof routes['programs.destroy']
  }
  levels: {
    show: typeof routes['levels.show']
  }
  levelSettings: {
    update: typeof routes['level_settings.update']
  }
  levelInstructors: {
    update: typeof routes['level_instructors.update']
  }
  levelCurricula: {
    update: typeof routes['level_curricula.update']
  }
  plans: {
    index: typeof routes['plans.index']
    create: typeof routes['plans.create']
    store: typeof routes['plans.store']
    edit: typeof routes['plans.edit']
    update: typeof routes['plans.update']
    destroy: typeof routes['plans.destroy']
  }
  swimYears: {
    index: typeof routes['swim_years.index']
    store: typeof routes['swim_years.store']
    update: typeof routes['swim_years.update']
    destroy: typeof routes['swim_years.destroy']
  }
  schoolAgeGroups: {
    store: typeof routes['school_age_groups.store']
    update: typeof routes['school_age_groups.update']
    destroy: typeof routes['school_age_groups.destroy']
  }
  lessonPhases: {
    store: typeof routes['lesson_phases.store']
    update: typeof routes['lesson_phases.update']
    move: typeof routes['lesson_phases.move']
  }
  agentAccess: {
    index: typeof routes['agent_access.index']
    revoke: typeof routes['agent_access.revoke']
  }
  skillBank: {
    index: typeof routes['skill_bank.index']
    store: typeof routes['skill_bank.store']
    update: typeof routes['skill_bank.update']
    destroy: typeof routes['skill_bank.destroy']
    unarchive: typeof routes['skill_bank.unarchive']
  }
  bankPacks: {
    index: typeof routes['bank_packs.index']
    update: typeof routes['bank_packs.update']
  }
  skillBankFamilies: {
    store: typeof routes['skill_bank_families.store']
    update: typeof routes['skill_bank_families.update']
    destroy: typeof routes['skill_bank_families.destroy']
  }
  activityBank: {
    index: typeof routes['activity_bank.index']
    store: typeof routes['activity_bank.store']
    update: typeof routes['activity_bank.update']
    destroy: typeof routes['activity_bank.destroy']
  }
  activityBankCategories: {
    store: typeof routes['activity_bank_categories.store']
    update: typeof routes['activity_bank_categories.update']
    destroy: typeof routes['activity_bank_categories.destroy']
  }
  activityBankTags: {
    store: typeof routes['activity_bank_tags.store']
    update: typeof routes['activity_bank_tags.update']
    destroy: typeof routes['activity_bank_tags.destroy']
  }
  curricula: {
    index: typeof routes['curricula.index']
    store: typeof routes['curricula.store']
    show: typeof routes['curricula.show']
    update: typeof routes['curricula.update']
    destroy: typeof routes['curricula.destroy']
  }
  curriculumStages: {
    store: typeof routes['curriculum_stages.store']
    show: typeof routes['curriculum_stages.show']
    update: typeof routes['curriculum_stages.update']
    destroy: typeof routes['curriculum_stages.destroy']
  }
  curriculumStageSkills: {
    store: typeof routes['curriculum_stage_skills.store']
    destroy: typeof routes['curriculum_stage_skills.destroy']
  }
  curriculumPlacements: {
    store: typeof routes['curriculum_placements.store']
    show: typeof routes['curriculum_placements.show']
    update: typeof routes['curriculum_placements.update']
    destroy: typeof routes['curriculum_placements.destroy']
  }
  curriculumClasses: {
    index: typeof routes['curriculum_classes.index']
    store: typeof routes['curriculum_classes.store']
    show: typeof routes['curriculum_classes.show']
    update: typeof routes['curriculum_classes.update']
    destroy: typeof routes['curriculum_classes.destroy']
  }
  curriculumClassGoals: {
    store: typeof routes['curriculum_class_goals.store']
    update: typeof routes['curriculum_class_goals.update']
    destroy: typeof routes['curriculum_class_goals.destroy']
  }
  curriculumClassSkills: {
    store: typeof routes['curriculum_class_skills.store']
    destroy: typeof routes['curriculum_class_skills.destroy']
  }
  curriculumClassPrerequisites: {
    store: typeof routes['curriculum_class_prerequisites.store']
    destroy: typeof routes['curriculum_class_prerequisites.destroy']
  }
  swimmingClasses: {
    index: typeof routes['swimming_classes.index']
    show: typeof routes['swimming_classes.show']
  }
  classLessons: {
    store: typeof routes['class_lessons.store']
    update: typeof routes['class_lessons.update']
    activitiesUpdate: typeof routes['class_lessons.activities_update']
    copyActivities: typeof routes['class_lessons.copy_activities']
    updatePlan: typeof routes['class_lessons.update_plan']
    submitPlan: typeof routes['class_lessons.submit_plan']
    approvePlan: typeof routes['class_lessons.approve_plan']
    sendBackPlan: typeof routes['class_lessons.send_back_plan']
    debrief: typeof routes['class_lessons.debrief']
    destroy: typeof routes['class_lessons.destroy']
  }
  lessons: {
    index: typeof routes['lessons.index']
    store: typeof routes['lessons.store']
  }
  lessonBookings: {
    store: typeof routes['lesson_bookings.store']
    destroy: typeof routes['lesson_bookings.destroy']
    storeSlot: typeof routes['lesson_bookings.store_slot']
  }
  attendance: {
    show: typeof routes['attendance.show']
    save: typeof routes['attendance.save']
  }
  learnerProgress: {
    show: typeof routes['learner_progress.show']
    reflection: typeof routes['learner_progress.reflection']
    comment: typeof routes['learner_progress.comment']
    assessment: typeof routes['learner_progress.assessment']
    placement: typeof routes['learner_progress.placement']
    followUp: typeof routes['learner_progress.follow_up']
  }
  incidentReports: {
    store: typeof routes['incident_reports.store']
    review: typeof routes['incident_reports.review']
  }
}
