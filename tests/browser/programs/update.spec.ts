import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import type User from '#models/user'

async function manager(): Promise<User> {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return user
}

test.group('Programs update', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('edits a program name and an existing level', async ({
    visit,
    route,
    browserContext,
    db,
  }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    await LevelFactory.merge({
      programId: program.id,
      name: 'Beginners',
      defaultFee: 5000,
    }).create()

    const page = await visit(route('programs.edit', { id: program.id }))
    await page.getByLabel('Program name').fill('Learn to Swim (Kids)')
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel('Lessons required to complete this Level').fill('8')
    await page.getByLabel('Fee (GHS)').fill('60')
    await page.getByRole('button', { name: 'Save level' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()

    await page.assertPath(route('programs.index'))
    await db.assertHas('programs', { id: program.id, name: 'Learn to Swim (Kids)' })
    await db.assertHas('levels', { program_id: program.id, default_fee: 6000 })
  })

  test('update ignores stages in the payload', async ({ visit, route, browserContext, assert }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    const level = await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()
    const stage = await LevelStage.create({
      code: 'L90ST901',
      levelId: level.id,
      name: 'Starter',
      position: 1,
      classesCount: 10,
      description: null,
    })
    await stage.related('skills').create({ name: 'Float', passCriteria: '5s', description: null })

    const page = await visit(route('programs.edit', { id: program.id }))
    await sendPageRequest(page, 'PUT', urlFor('programs.update', { id: program.id }), {
      name: 'Learn to Swim',
      description: 'x',
      levels: [
        {
          id: level.id,
          name: 'Beginners Renamed',
          ageGroup: '4-7',
          description: 'x',
          defaultFee: 50,
          classesCount: 8,
          audience: 'child',
          stages: [{ name: 'Hacked', position: 1, classesCount: 3 }],
        },
      ],
    })

    // The request ran: the level's own fields were saved.
    assert.equal((await level.refresh()).name, 'Beginners Renamed')
    const stages = await LevelStage.query().where('levelId', level.id)
    assert.lengthOf(stages, 1)
    assert.equal(stages[0].id, stage.id)
    assert.equal(stages[0].name, 'Starter')
    assert.lengthOf(await stage.related('skills').query(), 1)
  })

  test('update can relink and unlink a level', async ({ visit, route, browserContext, assert }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const organisationId = admin.activeOrganisationId!
    const program = await ProgramFactory.merge({ name: 'Learn to Swim', organisationId }).create()
    const level = await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()
    const curriculum = await Curriculum.create({
      organisationId,
      name: 'Watersmart',
      status: 'published',
    })
    for (const [index, name] of ['Starter', 'Explorer', 'Swimmer'].entries()) {
      await CurriculumStage.create({ curriculumId: curriculum.id, name, position: index + 1 })
    }

    const page = await visit(route('programs.edit', { id: program.id }))
    const save = (levelExtra: Record<string, unknown>) =>
      sendPageRequest(page, 'PUT', urlFor('programs.update', { id: program.id }), {
        name: 'Learn to Swim',
        description: 'x',
        levels: [
          {
            id: level.id,
            name: 'Beginners',
            ageGroup: '4-7',
            description: 'x',
            defaultFee: 50,
            classesCount: 8,
            audience: 'child',
            ...levelExtra,
          },
        ],
      })

    await save({ curriculumId: curriculum.id, stageCount: 2 })
    let fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.curriculumId, curriculum.id)
    assert.equal(fresh.stageCount, 2)
    const names = async () =>
      (await LevelStage.query().where('levelId', level.id).orderBy('position')).map((s) => s.name)
    assert.deepEqual(await names(), ['Starter', 'Explorer'])

    // Omitting curriculumId leaves link and stages untouched.
    await save({})
    fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.curriculumId, curriculum.id)
    assert.deepEqual(await names(), ['Starter', 'Explorer'])

    await save({ curriculumId: null })
    fresh = await Level.findOrFail(level.id)
    assert.isNull(fresh.curriculumId)
    assert.isNull(fresh.stageCount)
    assert.deepEqual(await names(), ['Starter', 'Explorer'])
  })

  test('adds a level to a program', async ({ visit, route, browserContext, db }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()

    const page = await visit(route('programs.edit', { id: program.id }))
    await page.getByRole('button', { name: 'Add level' }).click()
    await page.getByLabel('Level name').fill('Intermediate')
    await page.getByLabel('From age').selectOption('8')
    await page.getByLabel('To age').selectOption('12')
    await page.getByLabel('Lessons required to complete this Level').fill('8')
    await page.getByLabel('Fee (GHS)').fill('70')
    await page.getByLabel('Level description').fill('Next level.')
    await page.getByRole('button', { name: 'Save level' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()

    await page.assertPath(route('programs.index'))
    await db.assertHas('levels', {
      program_id: program.id,
      name: 'Intermediate',
      default_fee: 7000,
    })
    await db.assertCount('levels', 2)
  })

  test('adds a level inline from the program show page', async ({
    visit,
    route,
    browserContext,
    db,
  }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()

    const page = await visit(route('programs.show', { id: program.id }))
    await page.getByRole('button', { name: 'Add level' }).click()
    await page.getByLabel('Level name').fill('Intermediate')
    await page.getByLabel('From age').selectOption('8')
    await page.getByLabel('To age').selectOption('12')
    await page.getByLabel('Lessons required to complete this Level').fill('8')
    await page.getByLabel('Fee (GHS)').fill('70')
    await page.getByLabel('Level description').fill('Next level.')
    await page.getByRole('button', { name: 'Save level' }).click()

    await page.assertPath(route('programs.show', { id: program.id }))
    await page.assertVisible('text=Program updated.')
    await page.assertVisible(page.getByText('Intermediate'))
    await db.assertHas('levels', {
      program_id: program.id,
      name: 'Intermediate',
      default_fee: 7000,
    })
  })

  test('removes a level from a program', async ({ visit, route, browserContext, db }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Intermediate' }).create()

    const page = await visit(route('programs.edit', { id: program.id }))
    await page.getByRole('button', { name: 'Remove' }).last().click()
    await page.getByRole('button', { name: 'Save changes' }).click()

    await page.assertPath(route('programs.index'))
    await db.assertMissing('levels', { program_id: program.id, name: 'Intermediate' })
    await db.assertHas('levels', { program_id: program.id, name: 'Beginners' })
  })

  test('cannot submit an edit that leaves a program with zero levels', async ({
    visit,
    route,
    browserContext,
    db,
  }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()

    const page = await visit(route('programs.edit', { id: program.id }))
    await page.getByRole('button', { name: 'Remove' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()

    await page.assertPath(route('programs.edit', { id: program.id }))
    await db.assertHas('levels', { program_id: program.id, name: 'Beginners' })
  })

  test('rejects renaming to an existing program name (case-insensitive)', async ({
    visit,
    route,
    browserContext,
    db,
  }) => {
    const admin = await manager()
    await browserContext.loginAs(admin)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: admin.activeOrganisationId!,
    }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()
    await ProgramFactory.merge({
      name: 'Adult Lessons',
      organisationId: program.organisationId,
    }).create()

    const page = await visit(route('programs.edit', { id: program.id }))
    await page.getByLabel('Program name').fill('adult lessons')
    await page.getByRole('button', { name: 'Save changes' }).click()

    await page.assertVisible('text=A program with this name already exists')
    await db.assertHas('programs', { id: program.id, name: 'Learn to Swim' })
  })
})
