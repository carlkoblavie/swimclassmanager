import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'landing': { paramsTuple?: []; params?: {} }
    'home': { paramsTuple?: []; params?: {} }
    'release.index': { paramsTuple?: []; params?: {} }
    'docs.index': { paramsTuple?: []; params?: {} }
    'sign_in_links.create': { paramsTuple?: []; params?: {} }
    'sessions.store': { paramsTuple?: []; params?: {} }
    'sign_in_links.store': { paramsTuple?: []; params?: {} }
    'account_registrations.create': { paramsTuple?: []; params?: {} }
    'account_registrations.store': { paramsTuple?: []; params?: {} }
    'agent_oauth.protected_resource': { paramsTuple?: []; params?: {} }
    'agent_oauth.protected_resource_mcp': { paramsTuple?: []; params?: {} }
    'agent_oauth.authorization_server': { paramsTuple?: []; params?: {} }
    'agent_oauth.register': { paramsTuple?: []; params?: {} }
    'agent_oauth.token': { paramsTuple?: []; params?: {} }
    'agent_oauth.authorize': { paramsTuple?: []; params?: {} }
    'agent_oauth.decide': { paramsTuple?: []; params?: {} }
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'auth.verify': { paramsTuple?: []; params?: {} }
    'accounts.edit': { paramsTuple?: []; params?: {} }
    'accounts.update': { paramsTuple?: []; params?: {} }
    'account_passwords.edit': { paramsTuple?: []; params?: {} }
    'account_passwords.update': { paramsTuple?: []; params?: {} }
    'account_passwords.request': { paramsTuple?: []; params?: {} }
    'sessions.destroy': { paramsTuple?: []; params?: {} }
    'schools.create': { paramsTuple?: []; params?: {} }
    'schools.store': { paramsTuple?: []; params?: {} }
    'active_schools.update': { paramsTuple?: []; params?: {} }
    'members.index': { paramsTuple?: []; params?: {} }
    'members.disable': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'members.enable': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'invitations.create': { paramsTuple?: []; params?: {} }
    'invitations.store': { paramsTuple?: []; params?: {} }
    'memberships.store': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'signups.create': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'signups.store': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_plans.index': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_purchases.store': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_purchases.verify': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_plans.show': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue,'programId': ParamValue} }
    'api.accounts.store': { paramsTuple?: []; params?: {} }
    'paystack_webhooks.store': { paramsTuple?: []; params?: {} }
    'signups.index': { paramsTuple?: []; params?: {} }
    'signups.register': { paramsTuple?: []; params?: {} }
    'signup_imports.create': { paramsTuple?: []; params?: {} }
    'signup_imports.store': { paramsTuple?: []; params?: {} }
    'signups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'signups.add_plans': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'signups.update_contact': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learners.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learners.offboard': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'signups.withdraw': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learners.undo_offboard': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'finance.index': { paramsTuple?: []; params?: {} }
    'finance.defaulters': { paramsTuple?: []; params?: {} }
    'finance.payment_instructions': { paramsTuple?: []; params?: {} }
    'enrolment.index': { paramsTuple?: []; params?: {} }
    'learners.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'enrolment.place': { paramsTuple?: []; params?: {} }
    'enrolment.withdraw': { paramsTuple?: []; params?: {} }
    'enrolment.pause': { paramsTuple?: []; params?: {} }
    'enrolment.resume': { paramsTuple?: []; params?: {} }
    'enrolment.assign_stages': { paramsTuple?: []; params?: {} }
    'enrolment.remove_stages': { paramsTuple?: []; params?: {} }
    'enrolment.advance_stage': { paramsTuple?: []; params?: {} }
    'enrollment_plans.move_cycle': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.index': { paramsTuple?: []; params?: {} }
    'programs.create': { paramsTuple?: []; params?: {} }
    'programs.store': { paramsTuple?: []; params?: {} }
    'programs.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.edit': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'levels.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'level_settings.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'level_instructors.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'level_curricula.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.index': { paramsTuple?: []; params?: {} }
    'plans.create': { paramsTuple?: []; params?: {} }
    'plans.store': { paramsTuple?: []; params?: {} }
    'plans.edit': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.index': { paramsTuple?: []; params?: {} }
    'swim_years.store': { paramsTuple?: []; params?: {} }
    'swim_years.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'school_age_groups.store': { paramsTuple?: []; params?: {} }
    'school_age_groups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'school_age_groups.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_phases.store': { paramsTuple?: []; params?: {} }
    'lesson_phases.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_phases.move': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_access.index': { paramsTuple?: []; params?: {} }
    'agent_access.revoke': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.index': { paramsTuple?: []; params?: {} }
    'skill_bank.store': { paramsTuple?: []; params?: {} }
    'skill_bank.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.unarchive': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'bank_packs.index': { paramsTuple?: []; params?: {} }
    'bank_packs.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank_families.store': { paramsTuple?: []; params?: {} }
    'skill_bank_families.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank_families.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank.index': { paramsTuple?: []; params?: {} }
    'activity_bank.store': { paramsTuple?: []; params?: {} }
    'activity_bank.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_categories.store': { paramsTuple?: []; params?: {} }
    'activity_bank_categories.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_categories.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_tags.store': { paramsTuple?: []; params?: {} }
    'activity_bank_tags.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_tags.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curricula.index': { paramsTuple?: []; params?: {} }
    'curricula.store': { paramsTuple?: []; params?: {} }
    'curricula.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curricula.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curricula.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.store': { paramsTuple: [ParamValue]; params: {'curriculumId': ParamValue} }
    'curriculum_stages.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stage_skills.store': { paramsTuple: [ParamValue]; params: {'stageId': ParamValue} }
    'curriculum_stage_skills.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'stageId': ParamValue,'id': ParamValue} }
    'curriculum_placements.store': { paramsTuple: [ParamValue]; params: {'stageId': ParamValue} }
    'curriculum_placements.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_placements.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_placements.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.index': { paramsTuple?: []; params?: {} }
    'curriculum_classes.store': { paramsTuple?: []; params?: {} }
    'curriculum_classes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_goals.store': { paramsTuple: [ParamValue]; params: {'classId': ParamValue} }
    'curriculum_class_goals.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_goals.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_skills.store': { paramsTuple: [ParamValue]; params: {'classId': ParamValue} }
    'curriculum_class_skills.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'classId': ParamValue,'id': ParamValue} }
    'curriculum_class_prerequisites.store': { paramsTuple: [ParamValue]; params: {'classId': ParamValue} }
    'curriculum_class_prerequisites.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'classId': ParamValue,'id': ParamValue} }
    'swimming_classes.index': { paramsTuple?: []; params?: {} }
    'swimming_classes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lessons.index': { paramsTuple?: []; params?: {} }
    'lessons.store': { paramsTuple?: []; params?: {} }
    'class_lessons.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.activities_update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.copy_activities': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.update_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.submit_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.approve_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.send_back_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.debrief': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_bookings.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_bookings.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'enrollmentId': ParamValue} }
    'lesson_bookings.store_slot': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'attendance.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'attendance.save': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'home.lesson_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.reflection': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.comment': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.assessment': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.placement': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incident_reports.store': { paramsTuple?: []; params?: {} }
    'incident_reports.review': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  GET: {
    'landing': { paramsTuple?: []; params?: {} }
    'home': { paramsTuple?: []; params?: {} }
    'release.index': { paramsTuple?: []; params?: {} }
    'docs.index': { paramsTuple?: []; params?: {} }
    'sign_in_links.create': { paramsTuple?: []; params?: {} }
    'account_registrations.create': { paramsTuple?: []; params?: {} }
    'agent_oauth.protected_resource': { paramsTuple?: []; params?: {} }
    'agent_oauth.protected_resource_mcp': { paramsTuple?: []; params?: {} }
    'agent_oauth.authorization_server': { paramsTuple?: []; params?: {} }
    'agent_oauth.authorize': { paramsTuple?: []; params?: {} }
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'auth.verify': { paramsTuple?: []; params?: {} }
    'accounts.edit': { paramsTuple?: []; params?: {} }
    'account_passwords.edit': { paramsTuple?: []; params?: {} }
    'schools.create': { paramsTuple?: []; params?: {} }
    'members.index': { paramsTuple?: []; params?: {} }
    'invitations.create': { paramsTuple?: []; params?: {} }
    'memberships.store': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'signups.create': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_plans.index': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_purchases.verify': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_plans.show': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue,'programId': ParamValue} }
    'signups.index': { paramsTuple?: []; params?: {} }
    'signup_imports.create': { paramsTuple?: []; params?: {} }
    'finance.index': { paramsTuple?: []; params?: {} }
    'finance.defaulters': { paramsTuple?: []; params?: {} }
    'enrolment.index': { paramsTuple?: []; params?: {} }
    'learners.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.index': { paramsTuple?: []; params?: {} }
    'programs.create': { paramsTuple?: []; params?: {} }
    'programs.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.edit': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'levels.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.index': { paramsTuple?: []; params?: {} }
    'plans.create': { paramsTuple?: []; params?: {} }
    'plans.edit': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.index': { paramsTuple?: []; params?: {} }
    'agent_access.index': { paramsTuple?: []; params?: {} }
    'skill_bank.index': { paramsTuple?: []; params?: {} }
    'bank_packs.index': { paramsTuple?: []; params?: {} }
    'activity_bank.index': { paramsTuple?: []; params?: {} }
    'curricula.index': { paramsTuple?: []; params?: {} }
    'curricula.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_placements.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.index': { paramsTuple?: []; params?: {} }
    'curriculum_classes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swimming_classes.index': { paramsTuple?: []; params?: {} }
    'swimming_classes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lessons.index': { paramsTuple?: []; params?: {} }
    'attendance.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'home.lesson_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  HEAD: {
    'landing': { paramsTuple?: []; params?: {} }
    'home': { paramsTuple?: []; params?: {} }
    'release.index': { paramsTuple?: []; params?: {} }
    'docs.index': { paramsTuple?: []; params?: {} }
    'sign_in_links.create': { paramsTuple?: []; params?: {} }
    'account_registrations.create': { paramsTuple?: []; params?: {} }
    'agent_oauth.protected_resource': { paramsTuple?: []; params?: {} }
    'agent_oauth.protected_resource_mcp': { paramsTuple?: []; params?: {} }
    'agent_oauth.authorization_server': { paramsTuple?: []; params?: {} }
    'agent_oauth.authorize': { paramsTuple?: []; params?: {} }
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'auth.verify': { paramsTuple?: []; params?: {} }
    'accounts.edit': { paramsTuple?: []; params?: {} }
    'account_passwords.edit': { paramsTuple?: []; params?: {} }
    'schools.create': { paramsTuple?: []; params?: {} }
    'members.index': { paramsTuple?: []; params?: {} }
    'invitations.create': { paramsTuple?: []; params?: {} }
    'memberships.store': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'signups.create': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_plans.index': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_purchases.verify': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_plans.show': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue,'programId': ParamValue} }
    'signups.index': { paramsTuple?: []; params?: {} }
    'signup_imports.create': { paramsTuple?: []; params?: {} }
    'finance.index': { paramsTuple?: []; params?: {} }
    'finance.defaulters': { paramsTuple?: []; params?: {} }
    'enrolment.index': { paramsTuple?: []; params?: {} }
    'learners.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.index': { paramsTuple?: []; params?: {} }
    'programs.create': { paramsTuple?: []; params?: {} }
    'programs.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.edit': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'levels.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.index': { paramsTuple?: []; params?: {} }
    'plans.create': { paramsTuple?: []; params?: {} }
    'plans.edit': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.index': { paramsTuple?: []; params?: {} }
    'agent_access.index': { paramsTuple?: []; params?: {} }
    'skill_bank.index': { paramsTuple?: []; params?: {} }
    'bank_packs.index': { paramsTuple?: []; params?: {} }
    'activity_bank.index': { paramsTuple?: []; params?: {} }
    'curricula.index': { paramsTuple?: []; params?: {} }
    'curricula.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_placements.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.index': { paramsTuple?: []; params?: {} }
    'curriculum_classes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swimming_classes.index': { paramsTuple?: []; params?: {} }
    'swimming_classes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lessons.index': { paramsTuple?: []; params?: {} }
    'attendance.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'home.lesson_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  POST: {
    'sessions.store': { paramsTuple?: []; params?: {} }
    'sign_in_links.store': { paramsTuple?: []; params?: {} }
    'account_registrations.store': { paramsTuple?: []; params?: {} }
    'agent_oauth.register': { paramsTuple?: []; params?: {} }
    'agent_oauth.token': { paramsTuple?: []; params?: {} }
    'agent_oauth.decide': { paramsTuple?: []; params?: {} }
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'account_passwords.request': { paramsTuple?: []; params?: {} }
    'sessions.destroy': { paramsTuple?: []; params?: {} }
    'schools.store': { paramsTuple?: []; params?: {} }
    'members.disable': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'members.enable': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'invitations.store': { paramsTuple?: []; params?: {} }
    'signups.store': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'customer_purchases.store': { paramsTuple: [ParamValue,ParamValue]; params: {'organisationSlug': ParamValue,'schoolSlug': ParamValue} }
    'api.accounts.store': { paramsTuple?: []; params?: {} }
    'paystack_webhooks.store': { paramsTuple?: []; params?: {} }
    'signups.register': { paramsTuple?: []; params?: {} }
    'signup_imports.store': { paramsTuple?: []; params?: {} }
    'signups.add_plans': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learners.offboard': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'signups.withdraw': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'enrolment.place': { paramsTuple?: []; params?: {} }
    'enrolment.withdraw': { paramsTuple?: []; params?: {} }
    'enrolment.pause': { paramsTuple?: []; params?: {} }
    'enrolment.resume': { paramsTuple?: []; params?: {} }
    'enrolment.assign_stages': { paramsTuple?: []; params?: {} }
    'enrolment.remove_stages': { paramsTuple?: []; params?: {} }
    'enrolment.advance_stage': { paramsTuple?: []; params?: {} }
    'programs.store': { paramsTuple?: []; params?: {} }
    'plans.store': { paramsTuple?: []; params?: {} }
    'swim_years.store': { paramsTuple?: []; params?: {} }
    'school_age_groups.store': { paramsTuple?: []; params?: {} }
    'lesson_phases.store': { paramsTuple?: []; params?: {} }
    'lesson_phases.move': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_access.revoke': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.store': { paramsTuple?: []; params?: {} }
    'skill_bank.unarchive': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank_families.store': { paramsTuple?: []; params?: {} }
    'activity_bank.store': { paramsTuple?: []; params?: {} }
    'activity_bank_categories.store': { paramsTuple?: []; params?: {} }
    'activity_bank_tags.store': { paramsTuple?: []; params?: {} }
    'curricula.store': { paramsTuple?: []; params?: {} }
    'curriculum_stages.store': { paramsTuple: [ParamValue]; params: {'curriculumId': ParamValue} }
    'curriculum_stage_skills.store': { paramsTuple: [ParamValue]; params: {'stageId': ParamValue} }
    'curriculum_placements.store': { paramsTuple: [ParamValue]; params: {'stageId': ParamValue} }
    'curriculum_classes.store': { paramsTuple?: []; params?: {} }
    'curriculum_class_goals.store': { paramsTuple: [ParamValue]; params: {'classId': ParamValue} }
    'curriculum_class_skills.store': { paramsTuple: [ParamValue]; params: {'classId': ParamValue} }
    'curriculum_class_prerequisites.store': { paramsTuple: [ParamValue]; params: {'classId': ParamValue} }
    'class_lessons.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lessons.store': { paramsTuple?: []; params?: {} }
    'class_lessons.copy_activities': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.submit_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.approve_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.send_back_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.debrief': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_bookings.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_bookings.store_slot': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'attendance.save': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.reflection': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.comment': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.assessment': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.placement': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learner_progress.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incident_reports.store': { paramsTuple?: []; params?: {} }
    'incident_reports.review': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  OPTIONS: {
    'agent.mcp': { paramsTuple?: []; params?: {} }
  }
  PUT: {
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'programs.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'level_curricula.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'school_age_groups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'bank_packs.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank_families.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_categories.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_tags.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curricula.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_placements.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_goals.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PATCH: {
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'accounts.update': { paramsTuple?: []; params?: {} }
    'account_passwords.update': { paramsTuple?: []; params?: {} }
    'active_schools.update': { paramsTuple?: []; params?: {} }
    'signups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'signups.update_contact': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'learners.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'finance.payment_instructions': { paramsTuple?: []; params?: {} }
    'enrollment_plans.move_cycle': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'level_settings.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'level_instructors.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'school_age_groups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_phases.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'bank_packs.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank_families.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_categories.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_tags.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curricula.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_placements.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_goals.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.activities_update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'class_lessons.update_plan': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  DELETE: {
    'agent.mcp': { paramsTuple?: []; params?: {} }
    'learners.undo_offboard': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'programs.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'plans.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'swim_years.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'school_age_groups.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'skill_bank_families.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_categories.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'activity_bank_tags.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curricula.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stages.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_stage_skills.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'stageId': ParamValue,'id': ParamValue} }
    'curriculum_placements.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_classes.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_goals.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'curriculum_class_skills.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'classId': ParamValue,'id': ParamValue} }
    'curriculum_class_prerequisites.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'classId': ParamValue,'id': ParamValue} }
    'class_lessons.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lesson_bookings.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'enrollmentId': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}