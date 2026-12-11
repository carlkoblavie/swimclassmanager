import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import { seedRoles, joinSchool, seedProgramLevel } from '#tests/helpers'
import { RoleName } from '#values/role'

async function member(role: RoleName) {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, role)
  return { user, school }
}

test.group('Curriculum import from a Program', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('import a Program Level as a draft curriculum', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await member(RoleName.ADMINISTRATOR)
    await seedProgramLevel(undefined, school.organisationId)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.index'))
    await page.assertVisible('text=No curricula yet')
    await page.getByRole('link', { name: 'Import from a Program' }).first().click()
    await page.getByLabel('Aquatic Program · Aquatic therapy').check()
    await page.getByRole('button', { name: 'Import', exact: true }).click()

    await page.assertVisible(page.getByRole('heading', { name: 'Aquatic therapy', exact: true }))
    const curriculum = await Curriculum.query()
      .where('organisationId', school.organisationId)
      .firstOrFail()
    assert.equal(curriculum.status, 'draft')
    await page.assertPath(route('curricula.show', { id: curriculum.id }))

    // The tree lists the stages; the ladder lists the classes with their codes.
    await page.assertVisible(page.getByText('1. Water entry', { exact: true }))
    await page.assertVisible(page.getByText('2. Floating', { exact: true }))
    for (const title of [
      '1.1 Aquatic therapy · Water entry · Class 1',
      '1.2 Aquatic therapy · Water entry · Class 2',
      '2.1 Aquatic therapy · Floating · Class 1',
    ]) {
      // The ladder row, and a warning: an imported class has no skills until the author adds some.
      await page.assertVisible(
        page.getByRole('link', { name: new RegExp(`^${title.replace('.', '\\.')} Needs`) })
      )
      await page.assertVisible(page.getByRole('link', { name: `${title} has no skills yet` }))
    }

    const stage = await CurriculumStage.query()
      .where('curriculumId', curriculum.id)
      .where('position', 1)
      .firstOrFail()
    await page.goto(route('curriculum_stages.show', { id: stage.id }))
    const panel = page.getByTestId('stage-skills')
    await page.assertVisible(panel.getByText('0 of 2 covered', { exact: true }))
    await page.assertVisible(panel.getByText('Bubbles', { exact: true }))
    await page.assertVisible(panel.getByText('Front float', { exact: true }))
  })

  test('teachers cannot import', async ({ assert, visit, route, browserContext }) => {
    const { user } = await member(RoleName.TEACHER)
    await browserContext.loginAs(user)

    const page = await visit(route('home'))
    const response = await page.goto(route('curriculum_imports.create'))
    assert.equal(response?.status(), 403)
  })
})
