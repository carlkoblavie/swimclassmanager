import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Invitation from '#models/invitation'
import Membership from '#models/membership'
import StageInstructor from '#models/stage_instructor'
import InvitationTransformer from '#transformers/invitation_transformer'
import MembershipTransformer from '#transformers/membership_transformer'
import { RoleName } from '#values/role'

/** Where a member leaves history: lessons they coached, notes, assessments and follow-ups. */
const HISTORY_COLUMNS: [string, string][] = [
  ['class_lessons', 'coach_membership_id'],
  ['learner_reflections', 'author_membership_id'],
  ['learner_comments', 'author_membership_id'],
  ['learner_assessments', 'submitted_by_membership_id'],
  ['learner_assessments', 'confirmed_by_membership_id'],
  ['parent_follow_ups', 'sent_by_membership_id'],
]

/** The members among `membershipIds` that have any history at the school. */
async function membersWithHistory(membershipIds: number[]) {
  const found = new Set<number>()
  if (membershipIds.length === 0) {
    return found
  }
  for (const [table, column] of HISTORY_COLUMNS) {
    const rows = await db.from(table).whereIn(column, membershipIds).distinct(column)
    for (const row of rows) {
      found.add(Number(row[column]))
    }
  }
  return found
}

export default class MembersController {
  async index({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    const [members, invitations] = await Promise.all([
      Membership.query()
        .where('schoolId', schoolId)
        .preload('user')
        .preload('roles')
        // Instructors are now staffed per stage; count stages staffed.
        .withCount('stageInstructors', (query) => query.as('lessonsCount'))
        .orderBy('id'),
      Invitation.query()
        .where('schoolId', schoolId)
        .whereNull('acceptedAt')
        .preload('role')
        .orderBy('createdAt', 'desc'),
    ])

    const withHistory = await membersWithHistory(members.map((member) => member.id))

    return inertia.render('members/index', {
      members: MembershipTransformer.transform(members),
      // Members with no history are removed outright instead of disabled.
      removableMemberIds: members
        .filter((member) => !withHistory.has(member.id))
        .map((member) => member.id),
      invitations: InvitationTransformer.transform(invitations),
      currentUserId: user.id,
    })
  }

  /**
   * Disables a member: they lose access to this school and come off the stages they staffed,
   * while their lessons, attendance and notes stay. Re-enabling gives access back. A member
   * with no history at all is removed from the school instead.
   */
  async disable({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const membership = await Membership.query()
      .where('id', params.id)
      .where('schoolId', user.activeSchoolId!)
      .preload('roles')
      .preload('user')
      .firstOrFail()

    if (membership.userId === user.id) {
      session.flash('error', "You can't disable yourself.")
      return response.redirect().back()
    }

    const isAdministrator = membership.roles.some((role) => role.name === RoleName.ADMINISTRATOR)
    if (isAdministrator) {
      const otherAdministrators = await Membership.query()
        .where('schoolId', membership.schoolId)
        .whereNot('id', membership.id)
        .whereNull('disabledAt')
        .whereHas('roles', (roles) => roles.where('name', RoleName.ADMINISTRATOR))
        .first()
      if (!otherAdministrators) {
        session.flash('error', 'A school needs at least one active administrator.')
        return response.redirect().back()
      }
    }

    const name = membership.user?.fullName?.trim() || membership.user?.email || 'Member'

    const withHistory = await membersWithHistory([membership.id])
    if (!withHistory.has(membership.id)) {
      await db.transaction(async (trx) => {
        await trx.from('membership_roles').where('membership_id', membership.id).delete()
        await trx.from('stage_instructors').where('membership_id', membership.id).delete()
        await trx.from('memberships').where('id', membership.id).delete()
      })
      if (membership.user?.activeSchoolId === membership.schoolId) {
        membership.user.activeSchoolId = null
        await membership.user.save()
      }
      session.flash('success', `${name} is removed from the school.`)
      return response.redirect().toRoute('members.index')
    }

    membership.disabledAt = DateTime.now()
    await membership.save()
    await StageInstructor.query().where('membershipId', membership.id).delete()

    session.flash('success', `${name} is disabled.`)
    return response.redirect().toRoute('members.index')
  }

  async enable({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const membership = await Membership.query()
      .where('id', params.id)
      .where('schoolId', user.activeSchoolId!)
      .preload('user')
      .firstOrFail()

    membership.disabledAt = null
    await membership.save()

    const name = membership.user?.fullName?.trim() || membership.user?.email || 'Member'
    session.flash('success', `${name} is active again.`)
    return response.redirect().toRoute('members.index')
  }
}
