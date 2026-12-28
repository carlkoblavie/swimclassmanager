import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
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

async function curriculumWithStages(organisationId: number, count: number, name = 'Learn to Swim') {
  const curriculum = await Curriculum.create({ organisationId, name })
  const stages: CurriculumStage[] = []
  for (let index = 0; index < count; index++) {
    stages.push(
      await CurriculumStage.create({
        curriculumId: curriculum.id,
        name: `Stage name ${index + 1}`,
        position: index + 1,
      })
    )
  }
  return { curriculum, stages }
}

async function libraryClass(organisationId: number, name: string, durationMinutes = 30) {
  return CurriculumClass.create({ organisationId, name, durationMinutes, lessonsCount: 8 })
}

async function place(stage: CurriculumStage, curriculumClass: CurriculumClass, position: number) {
  return CurriculumStageClass.create({
    curriculumId: stage.curriculumId,
    curriculumStageId: stage.id,
    curriculumClassId: curriculumClass.id,
    position,
  })
}

async function postJson(page: any, url: string, body: object) {
  return page.evaluate(
    async ([target, payload]: [string, object]) => {
      // Runs in the browser; the server tsconfig has no DOM lib.
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      const res = await fetch(target, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: JSON.stringify(payload),
      })
      return res.status
    },
    [url, body] as [string, object]
  )
}

test.group('Curriculum classes and placements', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('create a class into a stage', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByRole('tab', { name: 'Create new' }).click()
    await page.getByLabel('Class name').fill('Floating basics')
    await page.getByLabel('Duration (minutes)').fill('30')
    await page.getByLabel('Number of lessons').fill('8')
    await page.getByRole('button', { name: 'Add class', exact: true }).click()

    await page.assertVisible(page.getByText('1.1 Floating basics', { exact: true }).first())
    await page.assertVisible('text=30 min · 8 lessons · 0 goals · 0 skills')
    // the tree lists it as well
    await page.assertVisible(page.getByText('1.1 Floating basics', { exact: true }).nth(1))

    const placements = await CurriculumStageClass.all()
    assert.lengthOf(placements, 1)
    const created = await CurriculumClass.firstOrFail()
    assert.equal(created.durationMinutes, 30)
    assert.equal(created.lessonsCount, 8)
    assert.equal(created.organisationId, school.organisationId)
  })

  test('the drawer saves a class with its objective, entry, goals and skills in one step', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    const entry = await libraryClass(school.organisationId, 'Water Confidence WTS001')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByLabel('Class name').fill('Floating basics')
    await page.getByLabel('Duration (minutes)').fill('30')
    await page.getByLabel('Number of lessons').fill('8')
    await page.getByLabel('Main objective').fill('Float on the front for five seconds')
    await page.getByRole('combobox', { name: 'Entry (pre-requisite)' }).click()
    await page.getByRole('option', { name: 'Water Confidence WTS001' }).click()
    await page.getByLabel('New goal').fill('Float unaided')
    await page.getByRole('button', { name: 'Add goal' }).click()
    await page.getByLabel('New goal').fill('Recover to standing')
    await page.getByLabel('New goal').press('Enter')
    // "Front float" is one of the global default skills every organisation sees.
    await page.getByRole('combobox', { name: 'Other skills' }).click()
    await page.getByRole('combobox', { name: 'Other skills' }).fill('Front fl')
    await page.getByRole('option', { name: 'Front float' }).click()
    await page.getByRole('button', { name: 'Save and add next' }).click()

    // The drawer stays open, cleared, for class 1.2.
    await page.assertVisible(page.getByText('Add class 1.2').first())
    await page.assertVisible('text=30 min · 8 lessons · 2 goals · 1 skill')
    assert.equal(await page.getByLabel('Class name').inputValue(), '')

    const created = await CurriculumClass.findByOrFail('name', 'Floating basics')
    assert.equal(created.mainObjective, 'Float on the front for five seconds')
    await created.load('goals')
    await created.load('skills')
    await created.load('prerequisites')
    assert.deepEqual(
      created.goals.toSorted((a, b) => a.position - b.position).map((goal) => goal.text),
      ['Float unaided', 'Recover to standing']
    )
    assert.deepEqual(
      created.skills.map((skill) => skill.name),
      ['Front float']
    )
    assert.deepEqual(
      created.prerequisites.map((prerequisite) => prerequisite.id),
      [entry.id]
    )
  })

  test('a duplicate class name is refused in the library', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    await libraryClass(school.organisationId, 'Floating basics')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByRole('tab', { name: 'Create new' }).click()
    await page.getByLabel('Class name').fill('  floating BASICS ')
    await page.getByLabel('Duration (minutes)').fill('30')
    await page.getByLabel('Number of lessons').fill('8')
    await page.getByRole('button', { name: 'Add class', exact: true }).click()
    await page.assertVisible('text=A class with this name already exists in the library.')

    assert.lengthOf(await CurriculumClass.all(), 1)
    assert.lengthOf(await CurriculumStageClass.all(), 0)
  })

  test('class view', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const placement = await place(stages[0], floating, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.getByRole('link', { name: 'Open' }).click()
    await page.assertVisible(page.getByRole('heading', { name: '1.1 Floating basics' }))
    await page.assertVisible(page.getByText('30 min', { exact: true }).first())
    await page.assertVisible(page.getByRole('main').getByText('Duration', { exact: true }))
    await page.assertVisible(page.getByRole('main').getByText('Goals', { exact: true }).first())
    await page.assertVisible(page.getByRole('main').getByText('Skills', { exact: true }).first())
    // lessons belong to Programs, not the curriculum
    await page.assertNotVisible(page.getByRole('main').getByText('Lessons', { exact: true }))
    await page.assertNotVisible('text=No lessons yet')
    await page.assertVisible('text=Main objective')
    await page.assertVisible('text=No pre-requisite')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await page.assertVisible(crumbs.getByRole('link', { name: 'Learn to Swim', exact: true }))
    await page.assertVisible(crumbs.getByRole('link', { name: 'Stage 1 · Stage name 1' }))
    await page.assertVisible(crumbs.getByText('1.1 Floating basics', { exact: true }))
    void placement
  })

  test('reuse a library class in another curriculum', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    const { stages: otherStages } = await curriculumWithStages(school.organisationId, 1, 'Squad')
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    await place(stages[0], floating, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: otherStages[0].id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByRole('tab', { name: 'Pick from library' }).click()
    await page.getByText('Floating basics', { exact: true }).last().click()
    await page.getByRole('button', { name: 'Add class', exact: true }).click()
    await page.assertVisible(page.getByText('1.1 Floating basics', { exact: true }).first())

    const placements = await CurriculumStageClass.query().orderBy('id')
    assert.lengthOf(placements, 2)
    assert.equal(placements[1].curriculumId, otherStages[0].curriculumId)
    assert.equal(placements[1].curriculumClassId, floating.id)
    assert.lengthOf(await CurriculumClass.all(), 1)
  })

  test('a class appears once per curriculum', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 2)
    const placed = await libraryClass(school.organisationId, 'Floating basics')
    await libraryClass(school.organisationId, 'Kicking')
    await place(stages[0], placed, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[1].id }))
    await page.getByRole('button', { name: 'Add class 2.1' }).click()
    await page.getByRole('tab', { name: 'Pick from library' }).click()
    await page.assertVisible(page.getByRole('dialog').getByText('Kicking', { exact: true }))
    await page.assertNotVisible(page.getByRole('dialog').getByText('Floating basics'))
  })

  test('moving a stage renumbers its class codes', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 2)
    await place(stages[0], await libraryClass(school.organisationId, 'Kicking'), 1)
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const placement = await place(stages[1], floating, 1)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[1].id }))
    await page.assertVisible(page.getByText('2.1 Floating basics', { exact: true }).first())
    await page.getByRole('button', { name: 'Move earlier' }).click()
    await page.assertVisible('text=Stage 1 of 2')
    await page.assertVisible(page.getByText('1.1 Floating basics', { exact: true }).first())
    await page.assertVisible(page.getByText('1.1 Floating basics', { exact: true }).nth(1))
    await page.assertNotVisible(page.getByText('2.1 Floating basics'))

    await page.goto(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByRole('heading', { name: '1.1 Floating basics' }))
  })

  test('move classes within a stage', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    const first = await place(stages[0], await libraryClass(school.organisationId, 'Kicking'), 1)
    const second = await place(stages[0], await libraryClass(school.organisationId, 'Floating'), 2)
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.assertVisible(page.getByText('1.1 Kicking', { exact: true }).first())
    await page.getByRole('button', { name: 'Move 1.1 Kicking down' }).click()
    await page.assertVisible(page.getByText('1.1 Floating', { exact: true }).first())
    await page.assertVisible(page.getByText('1.2 Kicking', { exact: true }).first())
    await page.getByRole('button', { name: 'Move 1.2 Kicking up' }).click()
    await page.assertVisible(page.getByText('1.1 Kicking', { exact: true }).first())

    await first.refresh()
    await second.refresh()
    assert.equal(first.position, 1)
    assert.equal(second.position, 2)
  })

  test('prev and next follow code order', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 2)
    const a = await place(stages[0], await libraryClass(school.organisationId, 'Kicking'), 1)
    const b = await place(stages[0], await libraryClass(school.organisationId, 'Floating'), 2)
    const c = await place(stages[1], await libraryClass(school.organisationId, 'Diving'), 1)
    await browserContext.loginAs(user)

    let page = await visit(route('curriculum_placements.show', { id: a.id }))
    await page.assertNotVisible(page.getByText('Previous', { exact: true }))
    await page.assertVisible(page.getByRole('link', { name: /Next.*1\.2 Floating/ }))

    page = await visit(route('curriculum_placements.show', { id: b.id }))
    await page.assertVisible(page.getByRole('link', { name: /Previous.*1\.1 Kicking/ }))
    await page.assertVisible(page.getByRole('link', { name: /Next.*2\.1 Diving/ }))

    page = await visit(route('curriculum_placements.show', { id: c.id }))
    await page.assertVisible(page.getByRole('link', { name: /Previous.*1\.2 Floating/ }))
    await page.assertNotVisible(page.getByText('Next', { exact: true }))
  })

  test('remove a placement keeps the class', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const placement = await place(stages[0], floating, 1)
    await browserContext.loginAs(user)

    let page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.getByRole('button', { name: 'Remove from stage' }).click()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await page.assertVisible('text=Stage 1 of 1')
    await page.assertVisible('text=No classes yet')

    assert.lengthOf(await CurriculumStageClass.all(), 0)
    assert.lengthOf(await CurriculumClass.all(), 1)

    page = await visit(route('curriculum_stages.show', { id: stages[0].id }))
    await page.getByRole('button', { name: 'Add class 1.1' }).click()
    await page.getByRole('tab', { name: 'Pick from library' }).click()
    await page.assertVisible(page.getByRole('dialog').getByText('Floating basics', { exact: true }))
  })

  test('another organisation cannot reach these classes', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { school } = await administrator()
    const { stages } = await curriculumWithStages(school.organisationId, 1)
    const floating = await libraryClass(school.organisationId, 'Floating basics')
    const placement = await place(stages[0], floating, 1)
    const { user: outsider, school: outsiderSchool } = await administrator()
    const { stages: outsiderStages } = await curriculumWithStages(
      outsiderSchool.organisationId,
      1,
      'Mine'
    )
    await browserContext.loginAs(outsider)

    const page = await visit(route('home'))
    const response = await page.goto(route('curriculum_placements.show', { id: placement.id }))
    assert.equal(response?.status(), 404)

    await page.goto(route('home'))
    const placementUrl = urlFor('curriculum_placements.update', { id: placement.id })
    assert.equal(await sendPageRequest(page, 'PUT', placementUrl, { move: 'down' }), 404)
    assert.equal(await sendPageRequest(page, 'DELETE', placementUrl), 404)
    const classUrl = urlFor('curriculum_classes.update', { id: floating.id })
    assert.equal(await sendPageRequest(page, 'PUT', classUrl, { name: 'Hijacked' }), 404)
    assert.equal(await sendPageRequest(page, 'DELETE', classUrl), 404)

    // placing another organisation's class into my own stage is refused too
    const storeUrl = urlFor('curriculum_placements.store', { stageId: outsiderStages[0].id })
    assert.equal(await postJson(page, storeUrl, { classId: floating.id }), 404)
    // and placing into another organisation's stage
    const foreignStore = urlFor('curriculum_placements.store', { stageId: stages[0].id })
    assert.equal(await postJson(page, foreignStore, { name: 'Sneaky', durationMinutes: 20 }), 404)

    await floating.refresh()
    assert.equal(floating.name, 'Floating basics')
    assert.lengthOf(await CurriculumClass.all(), 1)
    assert.lengthOf(await CurriculumStageClass.all(), 1)
  })
})
