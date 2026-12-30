import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { InvitationFactory } from '#database/factories/invitation_factory'
import { DateTime } from 'luxon'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import { joinSchool, seedLinkedLevel, seedRoles, seedSwimYear } from '#tests/helpers'
import Membership from '#models/membership'
import StageInstructor from '#models/stage_instructor'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'
import Role from '#models/role'

test.group('Members index', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('shows active members and pending invitations for the active school', async ({
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({
      createdByUserId: owner.id,
      name: 'Swim With Carl',
    }).create()
    await joinSchool(owner, school, RoleName.ADMINISTRATOR)

    const teacher = await UserFactory.merge({
      fullName: 'Amina Osei',
      email: 'amina@example.com',
      phone: '0555000111',
    }).create()
    await joinSchool(teacher, school, RoleName.TEACHER)

    const teacherRole = await Role.findByOrFail('name', RoleName.TEACHER)
    await InvitationFactory.merge({
      schoolId: school.id,
      roleId: teacherRole.id,
      email: 'pending@example.com',
      inviteeFirstName: 'Pending',
      inviteeLastName: 'Instructor',
    }).create()

    await browserContext.loginAs(owner)
    const page = await visit(route('members.index'))

    await page.assertPath(route('members.index'))
    await page.assertVisible(page.getByRole('heading', { name: 'Members' }))
    await page.assertVisible('text=Swim With Carl · Team')
    await page.assertVisible('text=Amina Osei')
    await page.assertVisible('text=Active (2)')
    await page.assertVisible('text=Invited (1)')
    await page.assertVisible('text=Disabled (0)')

    await page.getByRole('tab', { name: 'Invited (1)' }).click()
    await page.assertVisible('text=Pending Instructor')
  })

  test('an administrator can disable an instructor and turn them back on', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    await joinSchool(owner, school, RoleName.ADMINISTRATOR)
    const teacher = await UserFactory.apply('completed').create()
    teacher.fullName = 'Amina Osei'
    await teacher.save()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school)
    const { term } = await seedSwimYear(school)
    // Amina has coached a lesson, so she is disabled rather than removed.
    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      curriculumClassId: curriculumClasses[0][0].id,
    }).create()
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.now().minus({ days: 7 }).startOf('day'),
      coachMembershipId: membership.id,
    })
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })

    await browserContext.loginAs(owner)
    const page = await visit(route('members.index'))
    // You can't switch yourself off: Amina's is the only switch.
    const switches = await page.getByRole('switch').count()
    assert.equal(switches, 1)

    await page.getByRole('switch', { name: 'Amina Osei active' }).click({ force: true })
    await page.getByRole('button', { name: 'Disable member' }).click()
    await page.assertVisible('text=Amina Osei is disabled.')
    await page.assertVisible('text=Active (1)')
    await page.getByRole('tab', { name: 'Disabled (1)' }).click()
    await page.assertVisible('text=Amina Osei')

    const disabled = await Membership.findOrFail(membership.id)
    assert.isNotNull(disabled.disabledAt)
    assert.lengthOf(await StageInstructor.query().where('membershipId', membership.id), 0)

    // The disabled instructor is signed out and can't get back in.
    await browserContext.clearCookies()
    await browserContext.loginAs(teacher)
    const teacherPage = await visit(route('home'))
    await teacherPage.assertPath(route('sign_in_links.create'))
    await teacherPage.assertVisible('text=Your access has been turned off.')

    // Turning them back on gives access again.
    await browserContext.clearCookies()
    await browserContext.loginAs(owner)
    const again = await visit(route('members.index'))
    await again.getByRole('tab', { name: 'Disabled (1)' }).click()
    await again.getByRole('switch', { name: 'Amina Osei active' }).click({ force: true })
    await again.assertVisible('text=Amina Osei is active again.')
    const enabled = await Membership.findOrFail(membership.id)
    assert.isNull(enabled.disabledAt)
  })

  test('a member with no history is removed instead of disabled', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    await joinSchool(owner, school, RoleName.ADMINISTRATOR)
    const teacher = await UserFactory.apply('completed').create()
    teacher.fullName = 'Yaw Mensah'
    await teacher.save()
    const membership = await joinSchool(teacher, school, RoleName.TEACHER)
    const { levelStages } = await seedLinkedLevel(school)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: membership.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })

    await browserContext.loginAs(owner)
    const page = await visit(route('members.index'))
    await page.getByRole('switch', { name: 'Yaw Mensah active' }).click({ force: true })
    await page.assertVisible(page.getByRole('heading', { name: 'Remove Yaw Mensah?' }))
    await page.getByRole('button', { name: 'Remove member' }).click()
    await page.assertVisible('text=Yaw Mensah is removed from the school.')
    await page.assertVisible('text=Disabled (0)')
    await page.assertNotExists(page.getByText('Yaw Mensah', { exact: true }))

    assert.isNull(await Membership.find(membership.id))
    assert.lengthOf(await StageInstructor.query().where('membershipId', membership.id), 0)
    await teacher.refresh()
    assert.isNull(teacher.activeSchoolId)
  })

  test('the last administrator cannot be disabled', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    owner.fullName = 'Kofi Admin'
    await owner.save()
    const school = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const ownerMembership = await joinSchool(owner, school, RoleName.ADMINISTRATOR)
    const coach = await UserFactory.apply('completed').create()
    await joinSchool(coach, school, RoleName.HEAD_COACH)

    await browserContext.loginAs(coach)
    const page = await visit(route('members.index'))
    await page.getByRole('switch', { name: 'Kofi Admin active' }).click({ force: true })
    await page.getByRole('button', { name: 'Remove member' }).click()
    await page.assertVisible('text=A school needs at least one active administrator.')
    const stillActive = await Membership.findOrFail(ownerMembership.id)
    assert.isNull(stillActive.disabledAt)
  })
})
