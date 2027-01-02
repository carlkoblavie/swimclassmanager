import { definePermissions } from '@adonisplus/permissions'
import { RoleName } from '#values/role'

export const permissions = definePermissions({
  invitation: {
    create: 'Invite members to the school',
  },
  signup: {
    view: 'View learn-to-swim sign-ups',
  },
  finance: {
    view: 'See what families owe and email invoices',
  },
  enrolment: {
    view: 'View learner enrolments',
    place: 'Place learners into classes',
    withdraw: 'Withdraw learners from classes',
    pause: "Pause and resume a learner's enrolment",
  },
  lesson: {
    'generate': 'Generate class lessons',
    'edit': 'Edit lesson details',
    'activities.manage': 'Add and edit lesson activities',
    'instructors.manage': 'Assign lesson instructors',
    'instructors.bulk_manage': 'Assign instructors to multiple lessons',
    'review': 'Approve lesson plans instructors submit for review',
    'debrief': 'Comment on how a taught lesson went',
  },
  attendance: {
    take: 'Take lesson attendance',
  },
  learner: {
    reflect: "Write learners' weekly reflections",
    comment: 'Write head coach comments on learners',
    assess: "Score learners' skills at the end of a cycle",
    place: "Confirm learners' stage for the next cycle",
    offboard: 'Offboard learners who leave the school, and undo it',
  },
  parent: {
    follow_up: 'Email parents when a learner keeps missing lessons',
  },
  incident: {
    report: 'Report incidents at lessons',
    review: 'Review incident reports',
  },
  program: {
    manage: 'Manage swim programs and levels',
  },
  curriculum: {
    manage: 'Manage curricula and the class library',
  },
  class: {
    view: 'View swimming classes and sessions',
    manage: 'Manage swimming classes and sessions',
  },
  school: {
    create: 'Create schools in an organisation',
  },
  settings: {
    manage: 'Manage school settings, swim years, and terms',
  },
  agent: {
    connect: 'Connect an AI assistant that acts with your permissions',
  },
})

export type PermissionKey = ReturnType<typeof permissions.keys>[number]

/**
 * Which permission keys each role holds. Consumed by the seed migration
 * (real environments) and the `seedRoles` test helper.
 */
export const rolePermissions: Record<string, PermissionKey[]> = {
  [RoleName.ADMINISTRATOR]: [
    permissions.getKey('invitation.create'),
    permissions.getKey('signup.view'),
    permissions.getKey('finance.view'),
    permissions.getKey('learner.offboard'),
    permissions.getKey('enrolment.pause'),
    permissions.getKey('agent.connect'),
    permissions.getKey('enrolment.view'),
    permissions.getKey('enrolment.place'),
    permissions.getKey('lesson.generate'),
    permissions.getKey('lesson.edit'),
    permissions.getKey('lesson.activities.manage'),
    permissions.getKey('lesson.instructors.manage'),
    permissions.getKey('lesson.instructors.bulk_manage'),
    permissions.getKey('program.manage'),
    permissions.getKey('curriculum.manage'),
    permissions.getKey('class.view'),
    permissions.getKey('class.manage'),
    permissions.getKey('school.create'),
    permissions.getKey('settings.manage'),
    permissions.getKey('attendance.take'),
    permissions.getKey('incident.report'),
    permissions.getKey('incident.review'),
    permissions.getKey('lesson.review'),
    permissions.getKey('lesson.debrief'),
  ],
  [RoleName.HEAD_COACH]: [
    permissions.getKey('invitation.create'),
    permissions.getKey('signup.view'),
    permissions.getKey('enrolment.view'),
    permissions.getKey('enrolment.place'),
    permissions.getKey('lesson.generate'),
    permissions.getKey('program.manage'),
    permissions.getKey('curriculum.manage'),
    permissions.getKey('lesson.edit'),
    permissions.getKey('lesson.activities.manage'),
    permissions.getKey('lesson.instructors.manage'),
    permissions.getKey('lesson.instructors.bulk_manage'),
    permissions.getKey('class.view'),
    permissions.getKey('class.manage'),
    permissions.getKey('school.create'),
    permissions.getKey('settings.manage'),
    permissions.getKey('learner.comment'),
    permissions.getKey('learner.place'),
    permissions.getKey('incident.report'),
    permissions.getKey('incident.review'),
    permissions.getKey('lesson.review'),
    permissions.getKey('lesson.debrief'),
  ],
  [RoleName.TEACHER]: [
    permissions.getKey('class.view'),
    permissions.getKey('enrolment.view'),
    permissions.getKey('lesson.generate'),
    permissions.getKey('lesson.edit'),
    permissions.getKey('lesson.activities.manage'),
    permissions.getKey('learner.reflect'),
    permissions.getKey('learner.assess'),
    permissions.getKey('incident.report'),
    permissions.getKey('lesson.debrief'),
  ],
  [RoleName.ASSISTANT_COACH]: [
    permissions.getKey('class.view'),
    permissions.getKey('enrolment.view'),
    permissions.getKey('lesson.generate'),
    permissions.getKey('lesson.edit'),
    permissions.getKey('lesson.activities.manage'),
    permissions.getKey('learner.reflect'),
    permissions.getKey('learner.assess'),
    permissions.getKey('incident.report'),
    permissions.getKey('lesson.debrief'),
  ],
  [RoleName.DECK_SUPERVISOR]: [
    permissions.getKey('class.view'),
    permissions.getKey('attendance.take'),
    permissions.getKey('parent.follow_up'),
    permissions.getKey('incident.report'),
  ],
  [RoleName.PARENT]: [permissions.getKey('class.view')],
  [RoleName.STUDENT]: [permissions.getKey('class.view')],
}
