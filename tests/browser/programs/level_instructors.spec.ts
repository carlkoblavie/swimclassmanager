import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { LevelFactory } from '#database/factories/level_factory'
import LevelStage from '#models/level_stage'
import StageInstructor from '#models/stage_instructor'
import LevelCurriculumService from '#services/level_curriculum_service'
import { seedRoles, joinSchool, seedLinkedLevel } from '#tests/helpers'
import { ClassInstructorRole } from '#values/class_instructor_role'
import { RoleName } from '#values/role'

async function teacher(school: Parameters<typeof joinSchool>[1], fullName: string) {
  const user = await UserFactory.apply('completed').create()
  await user.merge({ fullName }).save()
  return joinSchool(user, school, RoleName.TEACHER)
}

async function staffing(levelStageId: number) {
  const rows = await StageInstructor.query().where('levelStageId', levelStageId).orderBy('role')
  return rows.map((row) => [row.membershipId, row.role])
}

test.group('Level instructors', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('Level settings staff every stage of that Level only, and later stages follow', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const lead = await teacher(school, 'Ama Mensah')
    const assistant = await teacher(school, 'Kofi Boateng')

    // The Level starts on stage 1 only; another Level shares the same curriculum.
    const { program, level, curriculum, levelStages } = await seedLinkedLevel(school, {
      stageCount: 1,
    })
    await level.merge({ name: 'Level One' }).save()
    const otherLevel = await LevelFactory.merge({ programId: program.id }).create()
    await new LevelCurriculumService().link(otherLevel, curriculum.id, 2)

    await browserContext.loginAs(manager)
    const page = await visit(route('programs.index', {}, { qs: { levelId: level.id } }))
    await page.getByRole('button', { name: 'Settings' }).click()
    const drawer = page.getByRole('dialog', { name: 'Level settings' })
    await page.assertVisible(
      drawer.getByTestId('level-instructors').getByText('No instructors assigned')
    )

    await drawer.getByRole('button', { name: 'Manage instructors' }).click()
    const dialog = page.getByRole('dialog', { name: 'Instructors · Level One' })
    await dialog.getByPlaceholder('No lead instructor').click()
    await page.getByRole('option', { name: 'Ama Mensah' }).click()
    await dialog.getByLabel('Kofi Boateng').check()
    await dialog.getByRole('button', { name: 'Save instructors' }).click()
    await page.assertVisible('text=Level instructors updated.')

    const expected = [
      [lead.id, ClassInstructorRole.LEAD],
      [assistant.id, ClassInstructorRole.SUPPORTING],
    ]
    assert.deepEqual(await staffing(levelStages[0].id), expected)
    // Another Level on the same curriculum keeps its own staffing.
    const otherStages = await LevelStage.query().where('levelId', otherLevel.id)
    for (const stage of otherStages) {
      assert.deepEqual(await staffing(stage.id), [])
    }

    // A stage added to the Level later takes the Level's instructors.
    await level.load('stages')
    await new LevelCurriculumService().link(level, curriculum.id, 2)
    const added = await LevelStage.query()
      .where('levelId', level.id)
      .where('position', 2)
      .firstOrFail()
    assert.deepEqual(await staffing(added.id), expected)

    // The stage pane shows them read-only and points to Level settings.
    const stagePage = await visit(
      route('programs.index', {}, { qs: { levelId: level.id, stageId: added.id } })
    )
    const region = stagePage.getByRole('region', { name: added.name })
    await stagePage.assertVisible(region.getByText('Lead: Ama Mensah · Assistants: Kofi Boateng'))
    await stagePage.assertVisible(region.getByText('Set in Level settings'))
  })

  test('stages staffed differently show as mixed until the Level is saved', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const ama = await teacher(school, 'Ama Mensah')
    const { level, levelStages } = await seedLinkedLevel(school)
    await StageInstructor.create({
      schoolId: school.id,
      levelStageId: levelStages[0].id,
      membershipId: ama.id,
      invitationId: null,
      role: ClassInstructorRole.LEAD,
    })

    await browserContext.loginAs(manager)
    const page = await visit(route('programs.index', {}, { qs: { levelId: level.id } }))
    await page.getByRole('button', { name: 'Settings' }).click()
    const drawer = page.getByRole('dialog', { name: 'Level settings' })
    await page.assertVisible(drawer.getByText('Different instructors on each stage'))
    await page.assertVisible(drawer.getByText('Saving sets the same instructors on every stage.'))
  })

  test('the curriculum stage page no longer assigns instructors', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { curriculumStages } = await seedLinkedLevel(school)

    await browserContext.loginAs(manager)
    const page = await visit(route('curriculum_stages.show', { id: curriculumStages[0].id }))
    await page.assertVisible(page.getByRole('heading', { name: curriculumStages[0].name }))
    await page.assertNotExists(page.getByTestId('stage-instructors'))
    await page.assertNotExists(page.getByRole('button', { name: 'Manage instructors' }))
  })
})
