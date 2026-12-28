import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function curriculumWithStage(organisationId: number, name = 'Learn to Swim') {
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

test.group('Deleting library classes', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a placed class cannot be deleted', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stage } = await curriculumWithStage(school.organisationId)
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const placement = await place(stage, floating, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByRole('button', { name: 'Delete class' }))
    assert.isTrue(await page.getByRole('button', { name: 'Delete class' }).isDisabled())
    await page.assertTextContains(
      page.getByTestId('delete-reason'),
      'Used in 1 curriculum — remove it from every stage first'
    )

    await sendPageRequest(page, 'DELETE', urlFor('curriculum_classes.destroy', { id: floating.id }))
    assert.isNotNull(await CurriculumClass.find(floating.id))
  })

  test('a prerequisite class cannot be deleted', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const kicking = await libraryClass(school.organisationId, 'Kicking')
    await CurriculumClassPrerequisite.create({
      curriculumClassId: kicking.id,
      prerequisiteClassId: floating.id,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.index'))
    await sendPageRequest(page, 'DELETE', urlFor('curriculum_classes.destroy', { id: floating.id }))
    assert.isNotNull(await CurriculumClass.find(floating.id))
  })

  test('a refused delete flashes the reason after the redirect', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stage } = await curriculumWithStage(school.organisationId)
    const placed = await libraryClass(school.organisationId, 'Floating basics')
    await place(stage, placed, 1)
    const required = await libraryClass(school.organisationId, 'Kicking')
    const dependant = await libraryClass(school.organisationId, 'Streamlining')
    await CurriculumClassPrerequisite.create({
      curriculumClassId: dependant.id,
      prerequisiteClassId: required.id,
    })
    await browserContext.loginAs(user)

    // The library list doesn't show deletion reasons, so text in the toast is the flash.
    const page = await visit(route('curriculum_classes.index'))
    const refuse = (id: number) =>
      page.evaluate(
        async (target: string) => {
          const { document } = globalThis as unknown as { document: { cookie: string } }
          const xsrf = document.cookie
            .split('; ')
            .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
            ?.slice('XSRF-TOKEN='.length)
          const response = await fetch(target, {
            method: 'DELETE',
            redirect: 'manual',
            headers: { 'Accept': 'text/html', 'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? '') },
          })
          return response.type === 'opaqueredirect'
        },
        urlFor('curriculum_classes.destroy', { id })
      )

    // Another class's prerequisite: the flash names the dependant class.
    assert.isTrue(await refuse(required.id))
    await page.goto(route('curriculum_classes.index'))
    await page.assertTextContains(
      page.locator('[data-sonner-toast]'),
      'Required by Streamlining — remove it as a prerequisite first'
    )
    assert.isNotNull(await CurriculumClass.find(required.id))

    // A placed class.
    assert.isTrue(await refuse(placed.id))
    await page.goto(route('curriculum_classes.index'))
    await page.assertTextContains(
      page.locator('[data-sonner-toast]'),
      'Used in 1 curriculum — remove it from every stage first'
    )
    assert.isNotNull(await CurriculumClass.find(placed.id))
  })

  test('deleting a stage or curriculum keeps its classes', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const first = await curriculumWithStage(school.organisationId, 'First')
    const second = await curriculumWithStage(school.organisationId, 'Second')
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const kicking = await libraryClass(school.organisationId, 'Kicking')
    await place(first.stage, floating, 1)
    await place(first.stage, kicking, 2)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.index'))
    await sendPageRequest(
      page,
      'DELETE',
      urlFor('curriculum_stages.destroy', { id: first.stage.id })
    )
    assert.lengthOf(await CurriculumStageClass.all(), 0)
    assert.lengthOf(await CurriculumClass.all(), 2)

    await page.goto(route('curriculum_stages.show', { id: second.stage.id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByRole('tab', { name: 'Pick from library' }).click()
    await page.assertVisible(page.getByText('Floating basics', { exact: true }).last())

    await place(second.stage, floating, 1)
    await sendPageRequest(page, 'DELETE', urlFor('curricula.destroy', { id: second.curriculum.id }))
    assert.lengthOf(await CurriculumStageClass.all(), 0)
    assert.isNull(await Curriculum.find(second.curriculum.id))
    assert.lengthOf(await CurriculumClass.all(), 2)
  })

  test('an unplaced class with no dependants can be deleted', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stage } = await curriculumWithStage(school.organisationId)
    const spare = await libraryClass(school.organisationId, 'Spare class')
    const other = await libraryClass(school.organisationId, 'Other class')
    // its own prerequisite link goes with it
    await CurriculumClassPrerequisite.create({
      curriculumClassId: spare.id,
      prerequisiteClassId: other.id,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stage.id }))
    await sendPageRequest(page, 'DELETE', urlFor('curriculum_classes.destroy', { id: spare.id }))
    assert.isNull(await CurriculumClass.find(spare.id))
    assert.isNotNull(await CurriculumClass.find(other.id))
    assert.lengthOf(await CurriculumClassPrerequisite.all(), 0)

    await page.goto(route('curriculum_stages.show', { id: stage.id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByRole('tab', { name: 'Pick from library' }).click()
    await page.assertVisible(page.getByText('Other class', { exact: true }).last())
    await page.assertNotVisible(page.getByText('Spare class', { exact: true }))
  })

  test('another organisation cannot delete a class', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school } = await administrator()
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const { user: outsider } = await administrator()
    await browserContext.loginAs(outsider)

    const page = await visit(route('home'))
    assert.equal(
      await sendPageRequest(
        page,
        'DELETE',
        urlFor('curriculum_classes.destroy', { id: floating.id })
      ),
      404
    )
    assert.isNotNull(await CurriculumClass.find(floating.id))
  })
})
