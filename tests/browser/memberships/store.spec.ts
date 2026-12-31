import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import hash from '@adonisjs/core/services/hash'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { InvitationFactory } from '#database/factories/invitation_factory'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'
import Role from '#models/role'
import User from '#models/user'
import Membership from '#models/membership'

test.group('Memberships store', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a valid token for a new email creates the account, joins with the role, and lands on complete-profile', async ({
    visit,
    route,
    db,
    assert,
  }) => {
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({ createdByUserId: founder.id }).create()
    const teacher = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacher.id,
      email: 'invitee@example.com',
      inviteeFirstName: 'Invited',
      inviteeLastName: 'Member',
      inviteePhone: '0555000222',
    }).create()

    const page = await visit(route('memberships.store', { token: invitation.token }))

    await page.assertPath(route('account_passwords.edit'))
    const invitedUser = await User.findByOrFail('email', 'invitee@example.com')
    assert.isTrue(await hash.use().verify(invitedUser.password!, 'Password123'))
    assert.isTrue(Boolean(invitedUser.mustChangePassword))
    await page.getByLabel('New password').fill('new-secure-password')
    await page.getByLabel('Confirm password').fill('new-secure-password')
    await page.getByRole('button', { name: 'Update password' }).click()

    await page.assertPath(route('accounts.edit'))
    assert.equal(await page.getByLabel('Full name').inputValue(), 'Invited Member')
    assert.equal(await page.getByLabel('Phone').inputValue(), '0555000222')
    await db.assertHas('users', { email: 'invitee@example.com' })
    await page.assertExists(page.getByRole('button', { name: 'Logout' }))

    const user = await User.findByOrFail('email', 'invitee@example.com')
    await db.assertHas('users', { id: user.id, active_school_id: school.id })
    const membership = await Membership.query()
      .where('school_id', school.id)
      .where('user_id', user.id)
      .firstOrFail()
    await membership.load('roles')
    assert.isTrue(membership.roles.some((role) => role.name === RoleName.TEACHER))
  })

  test('a valid token for an existing completed user signs in, joins, and lands on the school dashboard', async ({
    visit,
    route,
    db,
  }) => {
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({
      createdByUserId: founder.id,
      name: 'Aqua Swim School',
      location: 'Accra',
    }).create()
    const invitee = await UserFactory.apply('completed').create()
    const teacher = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacher.id,
      email: invitee.email,
    }).create()

    const page = await visit(route('memberships.store', { token: invitation.token }))

    await page.assertPath(route('home'))
    await page.assertVisible(page.getByRole('heading', { name: 'Aqua Swim School' }))
    await page.assertExists(page.getByRole('button', { name: 'Logout' }))
    await db.assertHas('memberships', { school_id: school.id, user_id: invitee.id })
    await db.assertHas('users', { id: invitee.id, active_school_id: school.id })
  })

  test('an expired invitation link shows the expired message and does not join', async ({
    visit,
    route,
    db,
  }) => {
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({ createdByUserId: founder.id }).create()
    const teacher = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.apply('expired')
      .merge({ schoolId: school.id, roleId: teacher.id, email: 'ghost@example.com' })
      .create()

    const page = await visit(route('memberships.store', { token: invitation.token }))

    await page.assertPath(route('sign_in_links.create'))
    await page.assertVisible(
      'text=This invitation has expired. Ask the person who invited you for a new one.'
    )
    await db.assertMissing('users', { email: 'ghost@example.com' })
    await db.assertCount('memberships', 0)
    await page.assertNotExists(page.getByRole('button', { name: 'Logout' }))
  })

  test('an already-used invitation link no longer signs anyone in', async ({
    visit,
    route,
    db,
  }) => {
    const invitee = await UserFactory.apply('completed').create()
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({ createdByUserId: founder.id }).create()
    const teacher = await Role.findByOrFail('name', RoleName.TEACHER)
    await joinSchool(invitee, school, RoleName.TEACHER)
    const invitation = await InvitationFactory.apply('accepted')
      .merge({ schoolId: school.id, roleId: teacher.id, email: invitee.email })
      .create()

    const page = await visit(route('memberships.store', { token: invitation.token }))

    // The invitee has chosen a password, so they sign in with it instead.
    await page.assertPath(route('sign_in_links.create'))
    await page.assertVisible(
      page.getByText('This invitation has already been used.', { exact: false })
    )
    await page.assertNotExists(page.getByRole('button', { name: 'Logout' }))
    await db.assertCount('memberships', 1)
  })

  test('an accepted link still works until the invitee has set their password', async ({
    visit,
    route,
  }) => {
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({ createdByUserId: founder.id }).create()
    const teacher = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacher.id,
      email: 'new-invitee@example.com',
    }).create()

    await visit(route('memberships.store', { token: invitation.token }))
    const again = await visit(route('memberships.store', { token: invitation.token }))

    await again.assertPath(route('account_passwords.edit'))
  })

  test('a superseded (old) token after a re-send no longer accepts', async ({
    visit,
    route,
    db,
  }) => {
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({ createdByUserId: founder.id }).create()
    const teacher = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacher.id,
      email: 'invitee@example.com',
    }).create()
    const oldToken = invitation.token
    invitation.token = `rotated-${oldToken}`
    await invitation.save()

    const page = await visit(route('memberships.store', { token: oldToken }))

    await page.assertPath(route('sign_in_links.create'))
    await page.assertVisible(
      'text=This invitation has expired. Ask the person who invited you for a new one.'
    )
    await db.assertMissing('users', { email: 'invitee@example.com' })
    await db.assertCount('memberships', 0)
  })

  test('accepting a pending Teacher invitation creates the membership with the Teacher role', async ({
    visit,
    route,
    assert,
  }) => {
    const founder = await UserFactory.create()
    const school = await SchoolFactory.merge({ createdByUserId: founder.id }).create()
    const invitee = await UserFactory.apply('completed')
      .merge({ email: 'teacher@example.com' })
      .create()
    const teacherRole = await Role.findByOrFail('name', RoleName.TEACHER)
    const invitation = await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacherRole.id,
      email: invitee.email,
      inviteeFirstName: 'Pending',
      inviteeLastName: 'Coach',
    }).create()

    const page = await visit(route('memberships.store', { token: invitation.token }))

    await page.assertPath(route('home'))
    await page.assertExists(page.getByRole('button', { name: 'Logout' }))
    const membership = await Membership.query()
      .where('schoolId', school.id)
      .where('userId', invitee.id)
      .firstOrFail()
    await membership.load('roles')
    assert.isTrue(membership.roles.some((role) => role.name === RoleName.TEACHER))
    await invitation.refresh()
    assert.isNotNull(invitation.acceptedAt)
  })
})
