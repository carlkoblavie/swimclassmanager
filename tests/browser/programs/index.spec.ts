import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import LevelStageSkill from '#models/level_stage_skill'
import SwimmingClass from '#models/swimming_class'
import CurriculumClass from '#models/curriculum_class'
import ClassSkill from '#models/class_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import { seedRoles, joinSchool, seedSwimYear } from '#tests/helpers'
import { RoleName } from '#values/role'
import SchoolLevelSetting from '#models/school_level_setting'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

test.group('Programs index', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('lists programs with their levels and each level fee', async ({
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
    await page.assertVisible('text=Learn to Swim')
    await page.assertVisible('text=Beginners')
    await page.assertVisible('text=4-7')
    await page.assertVisible('text=GHS 50.00')
  })

  test('shows an empty-catalog message', async ({ visit, route, browserContext }) => {
    const user = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
    await joinSchool(user, school, RoleName.ADMINISTRATOR)
    await browserContext.loginAs(user)

    const page = await visit(route('programs.index'))
    await page.assertVisible('text=No programs yet')
  })

  test('a level fee and availability reflect the viewing school, not another school', async ({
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

    const page = await visit(route('programs.index'))
    await page.assertVisible('text=GHS 50.00')
    await page.assertNotExists('text=GHS 40.00')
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

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Water Discovery/ }).click()
    await page.assertVisible('text=No classes in this stage yet.')
    await page.assertNotExists(page.getByRole('button', { name: 'Add class' }))
  })

  test('the expanded program row has no Add level button: levels are added in the program form', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: school.organisationId,
      description: 'This is Learn to swim for kids',
    }).create()
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    await page.assertVisible('text=This program has no levels yet.')
    await page.assertNotExists(page.getByRole('button', { name: 'Add level' }))
  })

  test('expanded stages list classes read-only: no code, edit or cancel', async ({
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
      code: 'P90L907',
      programId: program.id,
      name: 'Beginners',
      ageGroup: '4-7',
      description: 'Intro level.',
      defaultFee: 5000,
      classesCount: 10,
      capacity: 8,
    })
    const stage = await LevelStage.create({
      code: 'L90ST907',
      levelId: level.id,
      name: 'Water Discovery',
      position: 1,
      classesCount: 10,
      description: 'Intro stage.',
    })
    const skill = await LevelStageSkill.create({
      levelStageId: stage.id,
      name: 'Front float',
      passCriteria: 'Independent float and recovery',
      description: null,
    })
    const bankSkill = await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'legacy',
      sourceKey: `level_stage_skill:${skill.id}`,
      sourceVersion: null,
      family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
      name: skill.name,
      description: skill.description,
      passCriteria: skill.passCriteria,
      position: 1,
      isActive: true,
      createdByUserId: null,
    })
    const eveningSquad = await CurriculumClass.create({
      organisationId: school.organisationId,
      name: 'Evening squad',
      durationMinutes: 45,
    })
    const swimmingClass = await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: stage.id,
      curriculumClassId: eveningSquad.id,
      code: 'ST90CL01',
      name: 'Evening squad',
      durationMinutes: 45,
      location: null,
    })
    await ClassSkill.create({
      swimmingClassId: swimmingClass.id,
      skillBankSkillId: bankSkill.id,
      levelStageSkillId: skill.id,
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Water Discovery/ }).click()

    await page.assertVisible('text=Evening squad')
    await page.assertNotExists('text=ST90CL01')
    await page.assertNotExists(page.getByRole('button', { name: 'Add class' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Edit Evening squad' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Cancel Evening squad' }))
    await page.getByRole('button', { name: 'View details' }).click()
    await page.assertVisible(page.getByText('Front float', { exact: true }))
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
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: school.organisationId,
    }).create()
    const sourceLevel = await Level.create({
      code: 'P90L908',
      programId: program.id,
      name: 'Beginners',
      ageGroup: '4-7',
      description: 'Intro level.',
      defaultFee: 5000,
      classesCount: 10,
      capacity: 8,
    })
    const sourceStage = await LevelStage.create({
      code: 'L90ST908',
      levelId: sourceLevel.id,
      name: 'Water Discovery',
      position: 1,
      classesCount: 10,
      description: 'Intro stage.',
    })
    const skill = await LevelStageSkill.create({
      levelStageId: sourceStage.id,
      name: 'Front float',
      passCriteria: 'Independent float and recovery',
      description: null,
    })
    const bankSkill = await SkillBankSkill.create({
      organisationId: school.organisationId,
      sourceType: 'legacy',
      sourceKey: `level_stage_skill:${skill.id}`,
      sourceVersion: null,
      family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
      name: skill.name,
      description: skill.description,
      passCriteria: skill.passCriteria,
      position: 1,
      isActive: true,
      createdByUserId: null,
    })
    const eveningSquad = await CurriculumClass.create({
      organisationId: school.organisationId,
      name: 'Evening squad',
      durationMinutes: 45,
    })
    const swimmingClass = await SwimmingClass.create({
      schoolId: school.id,
      levelId: sourceLevel.id,
      levelStageId: sourceStage.id,
      termId: term.id,
      curriculumClassId: eveningSquad.id,
      code: 'ST90CL02',
      name: 'Evening squad',
      durationMinutes: 45,
      location: null,
    })
    await ClassSkill.create({
      swimmingClassId: swimmingClass.id,
      skillBankSkillId: bankSkill.id,
      levelStageSkillId: skill.id,
    })
    await browserContext.loginAs(manager)

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Water Discovery/ }).click()
    await page.assertVisible('text=Evening squad')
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

      const page = await visit(route('programs.index'))

      await page.assertVisible('text=Learn to Swim')
      await page.assertVisible('text=Beginners')
      await page.assertNotExists(page.getByRole('button', { name: 'Add class' }))
    })
})
