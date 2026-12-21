import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import LevelStageSkill from '#models/level_stage_skill'
import SwimmingClass from '#models/swimming_class'
import { seedRoles, joinSchool, seedSwimYear, seedLinkedLevel, seedBankSkill } from '#tests/helpers'
import { RoleName } from '#values/role'
import SchoolLevelSetting from '#models/school_level_setting'

test.group('Programs index', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('lists programs with their levels, and no fee (prices live on Plans)', async ({
    visit,
    route,
    browserContext,
  }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: school.organisationId,
    }).create()
    const level = await Level.create({
      code: 'P90L903',
      programId: program.id,
      name: 'Beginners',
      ageGroup: '4-7',
      description: 'Intro level.',
      defaultFee: 5000,
      capacity: 10,
    })
    await LevelStage.create({
      code: 'L90ST903',
      levelId: level.id,
      name: 'Water Discovery',
      position: 1,
      classesCount: 10,
      description: null,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('programs.index'))
    const cards = page.getByRole('list', { name: 'Programs', exact: true })
    await page.assertVisible(cards.getByText('Learn to Swim'))

    // The program's page lists its levels with age group; no fee.
    const programPage = await visit(`${route('programs.index')}?programId=${program.id}`)
    const details = programPage.getByRole('region', { name: 'Details', exact: true })
    await programPage.assertVisible(details.getByText('Beginners'))
    await programPage.assertVisible(details.getByText('4-7'))
    await programPage.assertNotExists(details.getByText(/GHS/))
  })

  test('shows an empty-catalog message', async ({ visit, route, browserContext }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    await browserContext.loginAs(user)

    const page = await visit(route('programs.index'))
    await page.assertVisible('text=No programs yet')
  })

  test('a level availability reflects the viewing school, not another school', async ({
    visit,
    route,
    browserContext,
  }) => {
    const owner = await UserFactory.apply('completed').create()
    const schoolA = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const schoolB = await SchoolFactory.merge({ createdByUserId: owner.id }).create()
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: schoolA.organisationId,
    }).create()
    const level = await Level.create({
      code: 'P90L904',
      programId: program.id,
      name: 'Beginners',
      ageGroup: '4-7',
      description: 'Intro level.',
      defaultFee: 5000,
      capacity: 10,
    })
    await SchoolLevelSetting.create({
      schoolId: schoolA.id,
      levelId: level.id,
      fee: 4000,
      available: false,
    })

    const userB = await UserFactory.apply('completed').create()
    await joinSchool(userB, schoolB, RoleName.PARENT)
    await browserContext.loginAs(userB)

    const page = await visit(`${route('programs.index')}?programId=${program.id}`)
    await page.assertVisible('text=Beginners')
    await page.assertNotExists(page.getByText(/GHS/))
    await page.assertNotExists('text=Unavailable')
  })

  test('stage rows have no Add class button: classes come from the curriculum', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: school.organisationId,
    }).create()
    const level = await Level.create({
      code: 'P90L905',
      programId: program.id,
      name: 'Beginners',
      ageGroup: '4-7',
      description: 'Intro level.',
      defaultFee: 5000,
      classesCount: 10,
      capacity: 8,
    })
    const stage = await LevelStage.create({
      code: 'L90ST904',
      levelId: level.id,
      name: 'Water Discovery',
      position: 1,
      classesCount: 10,
      description: null,
    })
    await LevelStageSkill.create({
      levelStageId: stage.id,
      name: 'Front float',
      passCriteria: 'Independent float and recovery',
      description: null,
    })
    await seedSwimYear(school)
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('programs.index')}?programId=${program.id}&levelId=${level.id}&stageId=${stage.id}`
    )
    await page.assertVisible('text=Link a curriculum to schedule classes')
    await page.assertNotExists(page.getByRole('button', { name: 'Add class' }))
  })

  test('the program page has no Add level button: levels are added in the program form', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: school.organisationId,
      description: 'This is Learn to swim for kids',
    }).create()
    await browserContext.loginAs(manager)

    const page = await visit(`${route('programs.index')}?programId=${program.id}`)
    await page.assertVisible('text=This program has no levels yet.')
    await page.assertNotExists(page.getByRole('button', { name: 'Add level' }))
  })

  test('a stage lists classes read-only: no code, edit or cancel', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { term } = await seedSwimYear(school)
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school, {
      classNamesByStage: [['Evening squad'], []],
    })
    const skill = await LevelStageSkill.create({
      levelStageId: levelStages[0].id,
      name: 'Front float',
      passCriteria: 'Independent float and recovery',
      description: null,
    })
    const bankSkill = await seedBankSkill(school.organisationId, skill)
    await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      termId: term.id,
      curriculumClassId: curriculumClasses[0][0].id,
      code: 'ST90CL01',
      name: 'Evening squad',
      durationMinutes: 45,
      location: null,
    })
    // Skills are read live from the curriculum class.
    await curriculumClasses[0][0].related('skills').attach([bankSkill.id])
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('programs.index')}?levelId=${level.id}&stageId=${levelStages[0].id}`
    )
    const details = page.getByRole('region', { name: 'Details', exact: true })

    await page.assertVisible(details.getByRole('link', { name: /Evening squad/ }).first())
    await page.assertNotExists('text=ST90CL01')
    await page.assertNotExists(page.getByRole('button', { name: 'Add class' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Edit Evening squad' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Cancel Evening squad' }))

    // The class page shows its details, with the curriculum skills, already open.
    await details
      .getByRole('link', { name: /Evening squad/ })
      .first()
      .click()
    await page.assertVisible(page.getByText('Front float'))
  })

  test('scheduled classes have no Duplicate button: new classes come from the curriculum', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const { term } = await seedSwimYear(school)
    const { level, levelStages, curriculumClasses } = await seedLinkedLevel(school, {
      classNamesByStage: [['Evening squad'], []],
    })
    await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      termId: term.id,
      curriculumClassId: curriculumClasses[0][0].id,
      code: 'ST90CL02',
      name: 'Evening squad',
      durationMinutes: 45,
      location: null,
    })
    await browserContext.loginAs(manager)

    const page = await visit(
      `${route('programs.index')}?levelId=${level.id}&stageId=${levelStages[0].id}`
    )
    await page.assertVisible(page.getByRole('link', { name: /Evening squad/ }).first())
    await page.assertNotExists(page.getByRole('button', { name: 'Duplicate Evening squad' }))
  })

  test('unavailable levels and non-managers have no stage-level add-class link')
    .with([
      { roleName: RoleName.ADMINISTRATOR, unavailable: true },
      { roleName: RoleName.PARENT, unavailable: false },
    ])
    .run(async ({ visit, route, browserContext }, { roleName, unavailable }) => {
      const user = await UserFactory.apply('completed').create()
      const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
      await joinSchool(user, school, roleName)
      const program = await ProgramFactory.merge({
        name: 'Learn to Swim',
        organisationId: school.organisationId,
      }).create()
      const level = await Level.create({
        code: 'P90L906',
        programId: program.id,
        name: 'Beginners',
        ageGroup: '4-7',
        description: 'Intro level.',
        defaultFee: 5000,
        capacity: 8,
      })
      if (unavailable) {
        await SchoolLevelSetting.create({
          schoolId: school.id,
          levelId: level.id,
          available: false,
        })
      }
      await browserContext.loginAs(user)

      const page = await visit(`${route('programs.index')}?programId=${program.id}`)

      const details = page.getByRole('region', { name: 'Details', exact: true })
      await page.assertVisible(details.getByRole('heading', { name: 'Learn to Swim' }))
      await page.assertVisible(details.getByText('Beginners'))
      await page.assertNotExists(page.getByRole('button', { name: 'Add class' }))
    })
})
