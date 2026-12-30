import string from '@adonisjs/core/helpers/string'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import mail from '@adonisjs/mail/services/main'
import { DateTime } from 'luxon'
import ClassAuthoringException from '#exceptions/class_authoring_exception'
import InvitationMail from '#mails/invitation'
import Invitation from '#models/invitation'
import type Level from '#models/level'
import LevelStage from '#models/level_stage'
import Membership from '#models/membership'
import Role from '#models/role'
import StageInstructor from '#models/stage_instructor'
import type School from '#models/school'
import {
  buildStageInstructorMap,
  type TransformedInstructor,
} from '#transformers/swimming_class_transformer'
import {
  ClassInstructorRole,
  type ClassInstructorRole as RoleValue,
} from '#values/class_instructor_role'
import { RoleName } from '#values/role'
import type { AssignStageInstructorsInput } from '#validators/swimming_class'

const INSTRUCTOR_ROLE_NAMES = [
  RoleName.TEACHER,
  RoleName.ASSISTANT_COACH,
  RoleName.HEAD_COACH,
] as string[]

function hasInstructorRole(membership: Membership): boolean {
  return membership.roles.some((role) => INSTRUCTOR_ROLE_NAMES.includes(role.name))
}

function uniqueNumbers(values: number[]): number[] {
  return [...new Set(values)]
}

type InstructorAssignment = {
  role: RoleValue
  membershipId: number | null
  invitationId: number | null
}

type ResolvedInstructors = {
  assignments: InstructorAssignment[]
  newInvitation?: Invitation
}

export default class StageInstructorService {
  /**
   * A school's stage instructors keyed by levelStageId, ready for the swimming
   * class transformer. Pass the stage ids in view to keep the query small. Without
   * `withEmails` the labels never fall back to an email (for members who may not see them).
   */
  async mapForSchool(
    schoolId: number,
    levelStageIds: number[],
    withEmails = true
  ): Promise<Map<number, TransformedInstructor[]>> {
    if (levelStageIds.length === 0) {
      return new Map()
    }
    const rows = await StageInstructor.query()
      .where('schoolId', schoolId)
      .whereIn('levelStageId', [...new Set(levelStageIds)])
      .preload('membership', (membershipQuery) => membershipQuery.preload('user'))
      .preload('invitation')
      .orderBy('role')
    return buildStageInstructorMap(rows, withEmails)
  }

  /**
   * Who can be picked as a stage instructor at a school: its Teachers, Assistant Coaches and
   * Head Coaches, and Teachers or Assistant Coaches invited but not joined yet.
   */
  async optionsForSchool(schoolId: number) {
    const memberships = await Membership.query()
      .where('schoolId', schoolId)
      .whereNull('disabledAt')
      .whereHas('roles', (rolesQuery) => rolesQuery.whereIn('name', INSTRUCTOR_ROLE_NAMES))
      .preload('user')
      .preload('roles')
      .orderBy('id')
    const invitations = await Invitation.query()
      .where('schoolId', schoolId)
      .whereHas('role', (roleQuery) =>
        roleQuery.whereIn('name', [RoleName.TEACHER, RoleName.ASSISTANT_COACH])
      )
      .whereNull('acceptedAt')
      .orderBy('id')
    return { memberships, invitations }
  }

  /**
   * Staff a Level for a school: one lead and any supporting instructors on every stage of the
   * Level, replacing what each stage had. The stages' classes and lessons follow.
   */
  async assignToLevel(
    school: School,
    level: Level,
    data: AssignStageInstructorsInput
  ): Promise<void> {
    await db.transaction(async (trx) => {
      const levelStages = await LevelStage.query({ client: trx })
        .where('levelId', level.id)
        .orderBy('position')
      if (levelStages.length === 0) {
        throw new ClassAuthoringException(
          'This Level has no stages yet. Link a curriculum in Level settings first.'
        )
      }
      const resolved = await this.resolveInstructors(school, data, trx)

      await StageInstructor.query({ client: trx })
        .where('schoolId', school.id)
        .whereIn(
          'levelStageId',
          levelStages.map((stage) => stage.id)
        )
        .delete()
      if (resolved.assignments.length > 0) {
        await StageInstructor.createMany(
          levelStages.flatMap((stage) =>
            resolved.assignments.map((assignment) => ({
              schoolId: school.id,
              levelStageId: stage.id,
              membershipId: assignment.membershipId,
              invitationId: assignment.invitationId,
              role: assignment.role,
            }))
          ),
          { client: trx }
        )
      }

      this.queueInvitationMail(resolved, school, trx)
    })
  }

  /**
   * A stage newly added to a Level takes each school's staffing of that Level, copied from
   * another of its stages. A Level's first stages start unstaffed.
   */
  async inheritStaffing(levelStage: LevelStage, trx: TransactionClientContract): Promise<void> {
    const rows = await StageInstructor.query({ client: trx })
      .whereIn(
        'levelStageId',
        LevelStage.query({ client: trx })
          .where('levelId', levelStage.levelId)
          .whereNot('id', levelStage.id)
          .select('id')
      )
      .orderBy('levelStageId')
    // One stage per school is the source, so a school's staffing is copied once.
    const sourceBySchool = new Map<number, number>()
    for (const row of rows) {
      if (!sourceBySchool.has(row.schoolId)) {
        sourceBySchool.set(row.schoolId, row.levelStageId)
      }
    }
    const copies = rows.filter((row) => sourceBySchool.get(row.schoolId) === row.levelStageId)
    if (copies.length > 0) {
      await StageInstructor.createMany(
        copies.map((row) => ({
          schoolId: row.schoolId,
          levelStageId: levelStage.id,
          membershipId: row.membershipId,
          invitationId: row.invitationId,
          role: row.role,
        })),
        { client: trx }
      )
    }
  }

  /**
   * Validate the selected instructor set: memberships must be Teachers or Head
   * Coaches of the school, invitations must be this school's pending Teacher or
   * Assistant Coach invitations, and the optional invite-new fields create (or
   * refresh) an invitation that joins the set.
   */
  protected async resolveInstructors(
    school: School,
    data: AssignStageInstructorsInput,
    trx: TransactionClientContract
  ): Promise<ResolvedInstructors> {
    if (data.leadInstructorMembershipId && data.leadInstructorInvitationId) {
      throw new ClassAuthoringException('Choose only one lead instructor.')
    }

    const leadMembershipId = data.leadInstructorMembershipId
    const leadInvitationId = data.leadInstructorInvitationId

    const supportingMembershipIds = uniqueNumbers(
      data.supportingInstructorMembershipIds ?? []
    ).filter((id) => id !== leadMembershipId)
    const supportingInvitationIds = uniqueNumbers(
      data.supportingInstructorInvitationIds ?? []
    ).filter((id) => id !== leadInvitationId)

    const membershipIds = uniqueNumbers(
      [leadMembershipId, ...supportingMembershipIds].filter((id): id is number => id !== undefined)
    )
    if (membershipIds.length > 0) {
      const memberships = await Membership.query({ client: trx })
        .whereIn('id', membershipIds)
        .where('schoolId', school.id)
        .whereNull('disabledAt')
        .preload('roles')

      if (
        memberships.length !== membershipIds.length ||
        !memberships.every((membership) => hasInstructorRole(membership))
      ) {
        throw new ClassAuthoringException('Choose Teachers or Head Coaches from this school.')
      }
    }

    const invitationIds = uniqueNumbers(
      [leadInvitationId, ...supportingInvitationIds].filter((id): id is number => id !== undefined)
    )
    if (invitationIds.length > 0) {
      const invitations = await Invitation.query({ client: trx })
        .whereIn('id', invitationIds)
        .where('schoolId', school.id)
        .whereHas('role', (roleQuery) =>
          roleQuery.whereIn('name', [RoleName.TEACHER, RoleName.ASSISTANT_COACH])
        )
        .whereNull('acceptedAt')

      if (invitations.length !== invitationIds.length) {
        throw new ClassAuthoringException(
          'Choose pending Teacher or Assistant Coach invitations from this school.'
        )
      }
    }

    const assignments: InstructorAssignment[] = [
      ...(leadMembershipId
        ? [{ role: ClassInstructorRole.LEAD, membershipId: leadMembershipId, invitationId: null }]
        : []),
      ...(leadInvitationId
        ? [{ role: ClassInstructorRole.LEAD, membershipId: null, invitationId: leadInvitationId }]
        : []),
      ...supportingMembershipIds.map((membershipId) => ({
        role: ClassInstructorRole.SUPPORTING,
        membershipId,
        invitationId: null,
      })),
      ...supportingInvitationIds.map((invitationId) => ({
        role: ClassInstructorRole.SUPPORTING,
        membershipId: null,
        invitationId,
      })),
    ]

    const hasInviteInput =
      data.inviteTeacherEmail ||
      data.inviteTeacherFirstName ||
      data.inviteTeacherLastName ||
      data.inviteTeacherPhone ||
      (data.inviteTeacherCertifications?.length ?? 0) > 0
    if (!hasInviteInput) {
      return { assignments }
    }

    if (
      !data.inviteTeacherEmail ||
      !data.inviteTeacherFirstName ||
      !data.inviteTeacherLastName ||
      !data.inviteTeacherPhone
    ) {
      throw new ClassAuthoringException(
        'Teacher first name, last name, phone, and email are required.'
      )
    }

    const teacherRole = await Role.findByOrFail('name', RoleName.TEACHER, { client: trx })
    const invitation = await Invitation.updateOrCreate(
      { schoolId: school.id, email: data.inviteTeacherEmail },
      {
        roleId: teacherRole.id,
        inviteeFirstName: data.inviteTeacherFirstName,
        inviteeLastName: data.inviteTeacherLastName,
        inviteePhone: data.inviteTeacherPhone,
        certifications: data.inviteTeacherCertifications ?? null,
        token: string.random(48),
        expiresAt: DateTime.now().plus({ days: 7 }),
        acceptedAt: null,
      },
      { client: trx }
    )

    if (!assignments.some((assignment) => assignment.invitationId === invitation.id)) {
      assignments.push({
        role: ClassInstructorRole.SUPPORTING,
        membershipId: null,
        invitationId: invitation.id,
      })
    }
    return { assignments, newInvitation: invitation }
  }

  /** Send the newly created teacher invitation once the transaction commits. */
  protected queueInvitationMail(
    resolved: ResolvedInstructors,
    school: School,
    trx: TransactionClientContract
  ): void {
    const invitation = resolved.newInvitation
    if (!invitation) {
      return
    }
    trx.after('commit', async () => {
      await mail.sendLater(
        new InvitationMail(invitation.email, invitation.token, school.name, RoleName.TEACHER)
      )
    })
  }
}
