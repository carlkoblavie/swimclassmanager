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

test.group('Curriculum stage instructors', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('staffing a curriculum stage staffs every Level built from it, school-wide', async ({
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

    const { program, level, curriculum, curriculumStages, levelStages } =
      await seedLinkedLevel(school)
    const secondLevel = await LevelFactory.merge({ programId: program.id }).create()
    await new LevelCurriculumService().link(secondLevel, curriculum.id, 2)
    // A Level that only goes up to the first stage is not touched by the second stage.
    const improver = curriculumStages[1]

    await browserContext.loginAs(manager)
    const page = await visit(route('curriculum_stages.show', { id: improver.id }))
    const panel = page.getByTestId('stage-instructors')
    await page.assertVisible(panel.getByText('No instructors assigned'))
    await page.assertVisible(
      panel.getByText('Applies to 2 Levels built from this stage', { exact: false })
    )

    await panel.getByRole('button', { name: 'Manage instructors' }).click()
    const dialog = page.getByRole('dialog', { name: 'Instructors · Improver' })
    await dialog.getByPlaceholder('No lead instructor').click()
    await page.getByRole('option', { name: 'Ama Mensah' }).click()
    await dialog.getByLabel('Kofi Boateng').check()
    await dialog.getByRole('button', { name: 'Save instructors' }).click()

    await page.assertVisible(panel.getByText('Lead: Ama Mensah · Assistants: Kofi Boateng'))

    const improverStages = await LevelStage.query()
      .whereIn('levelId', [level.id, secondLevel.id])
      .where('position', 2)
    assert.lengthOf(improverStages, 2)
    for (const stage of improverStages) {
      const rows = await StageInstructor.query().where('levelStageId', stage.id).orderBy('role')
      assert.deepEqual(
        rows.map((row) => [row.schoolId, row.membershipId, row.role]),
        [
          [school.id, lead.id, ClassInstructorRole.LEAD],
          [school.id, assistant.id, ClassInstructorRole.SUPPORTING],
        ]
      )
    }
    // The first stage keeps its own (empty) staffing.
    assert.lengthOf(await StageInstructor.query().where('levelStageId', levelStages[0].id), 0)

    // A Level linked later picks up the school's staffing for that stage.
    const thirdLevel = await LevelFactory.merge({ programId: program.id }).create()
    await new LevelCurriculumService().link(thirdLevel, curriculum.id, 2)
    const thirdImprover = await LevelStage.query()
      .where('levelId', thirdLevel.id)
      .where('position', 2)
      .firstOrFail()
    const inherited = await StageInstructor.query()
      .where('levelStageId', thirdImprover.id)
      .orderBy('role')
    assert.deepEqual(
      inherited.map((row) => [row.membershipId, row.role]),
      [
        [lead.id, ClassInstructorRole.LEAD],
        [assistant.id, ClassInstructorRole.SUPPORTING],
      ]
    )

    // Programs shows the staffing read-only.
    const programs = await visit(
      route(
        'programs.index',
        {},
        {
          qs: {
            levelId: level.id,
            stageId: improverStages.find((s) => s.levelId === level.id)!.id,
          },
        }
      )
    )
    const region = programs.getByRole('region', { name: 'Improver' })
    await programs.assertVisible(region.getByText('Lead: Ama Mensah'))
    await programs.assertVisible(region.getByText('Set on the curriculum stage'))
    await programs.assertNotExists(region.getByRole('button', { name: 'Manage' }))
  })

  test('a stage no Level uses cannot be staffed yet', async ({ visit, route, browserContext }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    // The Level only covers the first stage.
    const { curriculumStages } = await seedLinkedLevel(school, { stageCount: 1 })

    await browserContext.loginAs(manager)
    const page = await visit(route('curriculum_stages.show', { id: curriculumStages[1].id }))
    const panel = page.getByTestId('stage-instructors')
    await page.assertVisible(panel.getByText('No Level uses this stage yet', { exact: false }))
    await page.assertNotExists(panel.getByRole('button', { name: 'Manage instructors' }))
  })
})
