import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import Program from '#models/program'
import Level from '#models/level'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import { RoleName } from '#values/role'

test.group('Programs authorization', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a non-manager member does not see the manage controls', async ({
    visit,
    route,
    browserContext,
  }) => {
    const member = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: member.id }).create()
    await joinSchool(member, school, RoleName.PARENT)
    const program = await ProgramFactory.merge({
      name: 'Learn to Swim',
      organisationId: school.organisationId,
    }).create()
    await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()
    await browserContext.loginAs(member)

    const page = await visit(route('programs.index'))
    await page.assertVisible('text=Learn to Swim')
    await page.assertNotExists(page.getByRole('button', { name: 'Create program' }))
    await page.assertNotExists(page.getByRole('button', { name: 'Save' }))
  })

  test('a non-manager is denied a manage route ({heading})')
    .with([
      { routeName: 'programs.create' as const, needsProgram: false, heading: 'Create a program' },
      { routeName: 'programs.edit' as const, needsProgram: true, heading: 'Edit program' },
    ])
    .run(async ({ visit, route, browserContext }, row) => {
      const member = await UserFactory.apply('completed').create()
      const school = await SchoolFactory.merge({ createdByUserId: member.id }).create()
      await joinSchool(member, school, RoleName.PARENT)
      const program = await ProgramFactory.merge({
        name: 'Learn to Swim',
        organisationId: school.organisationId,
      }).create()
      await LevelFactory.merge({ programId: program.id, name: 'Beginners' }).create()
      await browserContext.loginAs(member)

      const target = row.needsProgram
        ? route('programs.edit', { id: program.id })
        : route('programs.create')
      const page = await visit(target)

      await page.assertNotExists(`text=${row.heading}`)
    })

  test("another organisation's program and level are not reachable", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const admin = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: admin.id }).create()
    await joinSchool(admin, school, RoleName.ADMINISTRATOR)
    await ProgramFactory.merge({
      name: 'Own Program',
      organisationId: school.organisationId,
    }).create()
    const foreign = await ProgramFactory.merge({ name: 'Foreign Program' }).create()
    const foreignLevel = await LevelFactory.merge({
      programId: foreign.id,
      name: 'Foreign Level',
    }).create()
    await browserContext.loginAs(admin)

    const index = await visit(route('programs.index'))
    const cards = index.getByRole('list', { name: 'Programs', exact: true })
    await index.assertVisible(cards.getByText('Own Program'))
    await index.assertNotExists('text=Foreign Program')

    const show = await browserContext.newPage()
    const showResponse = await show.goto(
      new URL(route('programs.show', { id: foreign.id }), index.url()).href
    )
    assert.equal(showResponse?.status(), 404)
    const edit = await show.goto(
      new URL(route('programs.edit', { id: foreign.id }), index.url()).href
    )
    assert.equal(edit?.status(), 404)
    const levelShow = await show.goto(
      new URL(route('levels.show', { id: foreignLevel.id }), index.url()).href
    )
    assert.equal(levelShow?.status(), 404)

    assert.equal(
      await sendPageRequest(index, 'PATCH', urlFor('programs.update', { id: foreign.id }), {
        name: 'Hijacked',
      }),
      404
    )
    assert.equal(
      await sendPageRequest(index, 'DELETE', urlFor('programs.destroy', { id: foreign.id }), {
        confirmName: 'Foreign Program',
      }),
      404
    )
    assert.equal(
      await sendPageRequest(index, 'PATCH', `/levels/${foreignLevel.id}/settings`, {
        fee: 1,
        available: false,
      }),
      404
    )

    const published = await Curriculum.create({
      organisationId: school.organisationId,
      name: 'Own Curriculum',
      status: 'published',
    })
    await CurriculumStage.create({ curriculumId: published.id, name: 'Splash', position: 1 })
    assert.equal(
      await sendPageRequest(
        index,
        'PUT',
        urlFor('level_curricula.update', { id: foreignLevel.id }),
        {
          curriculumId: published.id,
          stageCount: 1,
        }
      ),
      404
    )

    const unchanged = await Program.findOrFail(foreign.id)
    assert.equal(unchanged.name, 'Foreign Program')
    const level = await Level.findOrFail(foreignLevel.id)
    assert.equal(level.name, 'Foreign Level')
    assert.isNull(level.curriculumId)
    const settings = await level.related('schoolLevelSettings').query()
    assert.lengthOf(settings, 0)
  })
})
