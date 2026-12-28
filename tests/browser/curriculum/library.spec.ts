import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function curriculumWithStage(organisationId: number, name: string) {
  const curriculum = await Curriculum.create({ organisationId, name })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Stage',
    position: 1,
  })
  return { curriculum, stage }
}

async function libraryClass(organisationId: number, name: string) {
  return CurriculumClass.create({ organisationId, name, durationMinutes: 30, lessonsCount: 8 })
}

async function place(stage: CurriculumStage, curriculumClass: CurriculumClass, position: number) {
  return CurriculumStageClass.create({
    curriculumId: stage.curriculumId,
    curriculumStageId: stage.id,
    curriculumClassId: curriculumClass.id,
    position,
  })
}

test.group('Class library', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test("library lists every class with where it's used", async ({
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const first = await curriculumWithStage(school.organisationId, 'Learn to Swim')
    const second = await curriculumWithStage(school.organisationId, 'Water Confidence')
    const shared = await libraryClass(school.organisationId, 'Floating basics')
    await libraryClass(school.organisationId, 'Spare class')
    await place(first.stage, shared, 1)
    await place(second.stage, shared, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_classes.index'))
    const row = page.getByTestId('library-row').filter({ hasText: 'Floating basics' })
    await page.assertVisible(row.getByRole('link', { name: 'Learn to Swim · 1.1' }))
    await page.assertVisible(row.getByRole('link', { name: 'Water Confidence · 1.1' }))
    await page.assertTextContains(row, '0 skills · 0 goals · 30 min')
    const spare = page.getByTestId('library-row').filter({ hasText: 'Spare class' })
    await page.assertTextContains(spare, 'Not placed')

    await page.getByLabel('Search the library').fill('spare')
    await page.assertNotVisible(page.getByText('Floating basics', { exact: true }))
    await page.assertVisible(page.getByText('Spare class', { exact: true }))
  })

  test('library sorts class names naturally', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    for (const name of ['Class 10', 'Class 2', 'Class 1']) {
      await libraryClass(school.organisationId, name)
    }
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_classes.index'))
    await page.assertVisible(page.getByTestId('library-row').first())
    const names = await page.getByTestId('library-row').locator('a').allInnerTexts()
    assert.deepEqual(names, ['Class 1', 'Class 2', 'Class 10'])
  })

  test('create an unplaced class from the library', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    await libraryClass(school.organisationId, 'Floating basics')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_classes.index'))
    await page.getByRole('button', { name: '+ New class' }).click()
    await page.getByLabel('Class name').fill('Treading basics')
    await page.getByLabel('Duration (minutes)').fill('30')
    await page.getByLabel('Number of lessons').fill('8')
    await page.getByRole('button', { name: 'Create class' }).click()
    const row = page.getByTestId('library-row').filter({ hasText: 'Treading basics' })
    await page.assertTextContains(row, 'Not placed')
    assert.isNotNull(
      await CurriculumClass.query()
        .where('organisationId', school.organisationId)
        .where('name', 'Treading basics')
        .first()
    )

    await page.getByRole('button', { name: '+ New class' }).click()
    await page.getByLabel('Class name').fill('  floating BASICS ')
    await page.getByLabel('Number of lessons').fill('8')
    await page.getByRole('button', { name: 'Create class' }).click()
    await page.assertVisible('text=A class with this name already exists in the library.')
    assert.lengthOf(await CurriculumClass.all(), 2)
  })

  test('open and edit a class from the library', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stage } = await curriculumWithStage(school.organisationId, 'Learn to Swim')
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const placement = await place(stage, floating, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_classes.index'))
    await page.getByTestId('library-row').getByRole('link', { name: 'Floating basics' }).click()
    await page.waitForURL(`**${route('curriculum_classes.show', { id: floating.id })}`)
    await page.assertVisible(
      page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Floating basics')
    )
    await page.assertNotVisible(page.getByRole('button', { name: 'Remove from stage' }))

    await page.getByRole('button', { name: 'Edit details' }).click()
    await page.getByLabel('Name').fill('Floating fundamentals')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible(page.getByRole('heading', { name: 'Floating fundamentals' }))

    await page.getByLabel('New goal').fill('Floats for 10 seconds')
    await page.getByRole('button', { name: 'Add goal' }).click()
    await page.assertVisible(page.getByText('1 goal', { exact: true }))

    await page.getByLabel('Search skills').fill('Front')
    await page.getByRole('button', { name: 'Add Front float' }).click()
    await page.assertVisible(page.getByText('1 total', { exact: true }))

    assert.lengthOf(await CurriculumClassGoal.query().where('curriculumClassId', floating.id), 1)
    assert.lengthOf(await CurriculumClassSkill.query().where('curriculumClassId', floating.id), 1)

    await page.goto(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByRole('heading', { name: /Floating fundamentals/ }))
    await page.assertVisible(page.getByText('Floats for 10 seconds'))
    await page.assertVisible(page.getByTestId('covered-skills').getByText('Front float'))
  })

  test('delete an unplaced class from the library', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const spare = await libraryClass(school.organisationId, 'Spare class')
    await libraryClass(school.organisationId, 'Other class')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_classes.show', { id: spare.id }))
    await page.getByRole('button', { name: 'Delete class' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await page.waitForURL(`**${route('curriculum_classes.index')}`)
    await page.assertVisible('text=Class deleted.')
    await page.assertNotVisible(page.getByText('Spare class', { exact: true }))
    await page.assertVisible(page.getByText('Other class', { exact: true }))
    assert.isNull(await CurriculumClass.find(spare.id))
  })

  test('delete is refused with the reason', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stage } = await curriculumWithStage(school.organisationId, 'Learn to Swim')
    const placed = await libraryClass(school.organisationId, 'Floating basics')
    await place(stage, placed, 1)
    const required = await libraryClass(school.organisationId, 'Kicking')
    const dependant = await libraryClass(school.organisationId, 'Streamlining')
    await CurriculumClassPrerequisite.create({
      curriculumClassId: dependant.id,
      prerequisiteClassId: required.id,
    })
    await browserContext.loginAs(user)

    let page = await visit(route('curriculum_classes.show', { id: placed.id }))
    assert.isTrue(await page.getByRole('button', { name: 'Delete class' }).isDisabled())
    await page.assertTextContains(
      page.getByTestId('delete-reason'),
      'Used in 1 curriculum — remove it from every stage first'
    )

    page = await visit(route('curriculum_classes.show', { id: required.id }))
    assert.isTrue(await page.getByRole('button', { name: 'Delete class' }).isDisabled())
    await page.assertTextContains(page.getByTestId('delete-reason'), 'Streamlining')
    assert.isNotNull(await CurriculumClass.find(required.id))
  })

  test('another organisation cannot see the library classes', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school } = await administrator()
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const { user: outsider, school: otherSchool } = await administrator()
    await libraryClass(otherSchool.organisationId, 'Their own class')
    await browserContext.loginAs(outsider)

    const page = await visit(route('curriculum_classes.index'))
    await page.assertVisible(page.getByText('Their own class', { exact: true }))
    await page.assertNotVisible(page.getByText('Floating basics', { exact: true }))

    const response = await page.goto(route('curriculum_classes.show', { id: floating.id }))
    assert.equal(response?.status(), 404)
  })
})
