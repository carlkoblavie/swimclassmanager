import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SkillBankSkill from '#models/skill_bank_skill'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function bankSkill(organisationId: number | null, name: string) {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'custom',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name,
    description: null,
    passCriteria: null,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
}

/** One curriculum with one stage holding the named classes in order (1.1, 1.2, ...). */
async function curriculumWith(
  organisationId: number,
  names: string[],
  options: { skills?: boolean } = {}
) {
  const curriculum = await Curriculum.create({ organisationId, name: 'Learn to Swim' })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Water confidence',
    position: 1,
  })
  const skill = await bankSkill(organisationId, 'Front float')
  const classes: CurriculumClass[] = []
  const placements: CurriculumStageClass[] = []
  for (const [index, name] of names.entries()) {
    const curriculumClass = await CurriculumClass.create({
      organisationId,
      name,
      durationMinutes: 30,
      lessonsCount: 8,
    })
    if (options.skills !== false) {
      await CurriculumClassSkill.create({
        curriculumClassId: curriculumClass.id,
        skillBankSkillId: skill.id,
      })
    }
    classes.push(curriculumClass)
    placements.push(
      await CurriculumStageClass.create({
        curriculumId: curriculum.id,
        curriculumStageId: stage.id,
        curriculumClassId: curriculumClass.id,
        position: index + 1,
      })
    )
  }
  return { curriculum, stage, classes, placements }
}

async function sendJson(page: any, method: string, url: string, body: object) {
  return page.evaluate(
    async ([verb, target, payload]: [string, string, object]) => {
      // Runs in the browser; the server tsconfig has no DOM lib.
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      const res = await fetch(target, {
        method: verb,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: JSON.stringify(payload),
        redirect: 'manual',
      })
      return { status: res.status }
    },
    [method, url, body] as [string, string, object]
  )
}

test.group('Curriculum prerequisites', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('add a prerequisite', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { placements, classes, curriculum } = await curriculumWith(school.organisationId, [
      'Floating',
      'Kicking',
    ])
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placements[1].id }))
    await page.assertVisible('text=No pre-requisite')
    await page.getByLabel('Search classes').fill('Float')
    await page.getByRole('button', { name: 'Add pre-requisite Floating' }).click()
    await page.assertVisible(page.getByTestId('prerequisites').getByText('1.1 Floating'))
    await page.assertNotVisible(page.getByText('No pre-requisite'))

    const links = await CurriculumClassPrerequisite.all()
    assert.lengthOf(links, 1)
    assert.equal(links[0].curriculumClassId, classes[1].id)
    assert.equal(links[0].prerequisiteClassId, classes[0].id)

    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertNotVisible(page.getByTestId('warnings'))
    await page.assertVisible(page.getByRole('button', { name: 'Publish' }))

    // The prerequisite link opens the prerequisite's class view.
    await page.goto(route('curriculum_placements.show', { id: placements[1].id }))
    await page.getByTestId('prerequisites').getByRole('link', { name: '1.1 Floating' }).click()
    await page.assertVisible(page.getByRole('heading', { name: '1.1 Floating' }))

    await page.goto(route('curriculum_placements.show', { id: placements[1].id }))
    await page.getByRole('button', { name: 'Remove pre-requisite Floating' }).click()
    await page.assertVisible('text=No pre-requisite')
    assert.lengthOf(await CurriculumClassPrerequisite.all(), 0)
  })

  test('a cycle is refused', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { placements } = await curriculumWith(school.organisationId, ['Floating', 'Kicking'])
    await browserContext.loginAs(user)

    const second = await visit(route('curriculum_placements.show', { id: placements[1].id }))
    await second.getByLabel('Search classes').fill('Float')
    await second.getByRole('button', { name: 'Add pre-requisite Floating' }).click()
    await second.assertVisible(second.getByTestId('prerequisites').getByText('1.1 Floating'))

    const page = await visit(route('curriculum_placements.show', { id: placements[0].id }))
    await page.getByLabel('Search classes').fill('Kick')
    await page.getByRole('button', { name: 'Add pre-requisite Kicking' }).click()
    await page.assertVisible('text=That would make these classes depend on each other.')
    assert.lengthOf(await CurriculumClassPrerequisite.all(), 1)
  })

  test('out-of-order prerequisite warns and blocks publishing', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { curriculum, stage, classes, placements } = await curriculumWith(school.organisationId, [
      'Floating',
      'Kicking',
    ])
    await CurriculumClassPrerequisite.create({
      curriculumClassId: classes[1].id,
      prerequisiteClassId: classes[0].id,
    })
    await browserContext.loginAs(user)

    // Move 1.2 Kicking above 1.1 Floating.
    const stagePage = await visit(route('curriculum_stages.show', { id: stage.id }))
    await stagePage.getByRole('button', { name: 'Move 1.2 Kicking up' }).click()
    await stagePage.assertVisible(stagePage.getByTestId('placement-warning').first())

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await page.assertVisible(
      page.getByTestId('warnings').getByText('1.1 Kicking needs Floating first')
    )
    await page.assertVisible(page.getByRole('button', { name: 'Publish' }))
    await page.assertDisabled(page.getByRole('button', { name: 'Publish' }))
    await page.assertVisible('text=Resolve 1 warning to publish.')

    // A direct PUT is refused too.
    const url = urlFor('curricula.update', { id: curriculum.id })
    const refused = await sendJson(page, 'PUT', url, { name: 'Learn to Swim', status: 'published' })
    assert.equal(refused.status, 0) // an opaque redirect: the refusal redirects back with a flash
    await page.reload()
    await page.assertVisible('text=Resolve the warnings before publishing this curriculum.')
    assert.equal((await curriculum.refresh()).status, 'draft')

    // Renaming still saves, as a draft.
    await page.getByRole('button', { name: 'Edit details' }).click()
    await page.getByLabel('Name').fill('Learn to Swim 2')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible(page.getByRole('heading', { name: 'Learn to Swim 2' }))
    await curriculum.refresh()
    assert.equal(curriculum.name, 'Learn to Swim 2')
    assert.equal(curriculum.status, 'draft')
    void placements
  })

  test('a class without skills blocks publishing', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { curriculum } = await curriculumWith(school.organisationId, ['Floating'], {
      skills: false,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await page.assertVisible(
      page.getByTestId('warnings').getByText('1.1 Floating has no skills yet')
    )
    await page.assertDisabled(page.getByRole('button', { name: 'Publish' }))

    const url = urlFor('curricula.update', { id: curriculum.id })
    await sendJson(page, 'PUT', url, { name: 'Learn to Swim', status: 'published' })
    assert.equal((await curriculum.refresh()).status, 'draft')
  })

  test('publish when clean', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { curriculum } = await curriculumWith(school.organisationId, ['Floating', 'Kicking'])
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await page.assertVisible('text=Draft')
    await page.getByRole('button', { name: 'Publish' }).click()
    await page.assertVisible(page.getByText('Published', { exact: true }))
    assert.equal((await curriculum.refresh()).status, 'published')

    await page.getByRole('button', { name: 'Unpublish' }).click()
    await page.assertVisible(page.getByText('Draft', { exact: true }))
    assert.equal((await curriculum.refresh()).status, 'draft')
  })

  test('prerequisite routes are scoped to the organisation', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { school: otherSchool } = await administrator()
    const { classes } = await curriculumWith(school.organisationId, ['Floating', 'Kicking'])
    const foreign = await curriculumWith(otherSchool.organisationId, ['Foreign A', 'Foreign B'])
    await browserContext.loginAs(user)

    const page = await visit(
      route('curriculum_placements.show', {
        id: 0 + (await firstPlacementId(school.organisationId)),
      })
    )

    // Another organisation's class as a prerequisite of mine: refused, no row.
    const store = urlFor('curriculum_class_prerequisites.store', { classId: classes[1].id })
    const foreignAsPrerequisite = await sendJson(page, 'POST', store, {
      prerequisiteClassId: foreign.classes[0].id,
    })
    assert.equal(foreignAsPrerequisite.status, 404)
    assert.lengthOf(await CurriculumClassPrerequisite.all(), 0)

    // My class as a prerequisite of another organisation's class: 404, no row.
    const foreignStore = urlFor('curriculum_class_prerequisites.store', {
      classId: foreign.classes[1].id,
    })
    const foreignTarget = await sendJson(page, 'POST', foreignStore, {
      prerequisiteClassId: classes[0].id,
    })
    assert.equal(foreignTarget.status, 404)
    assert.lengthOf(await CurriculumClassPrerequisite.all(), 0)

    // Removing a prerequisite of another organisation's class: 404, row kept.
    await CurriculumClassPrerequisite.create({
      curriculumClassId: foreign.classes[1].id,
      prerequisiteClassId: foreign.classes[0].id,
    })
    const destroy = urlFor('curriculum_class_prerequisites.destroy', {
      classId: foreign.classes[1].id,
      id: foreign.classes[0].id,
    })
    const removed = await sendJson(page, 'DELETE', destroy, {})
    assert.equal(removed.status, 404)
    assert.lengthOf(await CurriculumClassPrerequisite.all(), 1)

    // Another organisation's curriculum cannot be published through mine.
    const update = urlFor('curricula.update', { id: foreign.curriculum.id })
    const publish = await sendJson(page, 'PUT', update, { name: 'x', status: 'published' })
    assert.equal(publish.status, 404)
    assert.equal((await foreign.curriculum.refresh()).status, 'draft')

    // The class view of another organisation's placement is a 404, not a leak.
    const response = await page.goto(
      route('curriculum_placements.show', { id: foreign.placements[0].id })
    )
    assert.equal(response?.status(), 404)
  })
})

async function firstPlacementId(organisationId: number) {
  const placement = await CurriculumStageClass.query()
    .whereHas('curriculum', (query) => query.where('organisationId', organisationId))
    .firstOrFail()
  return placement.id
}
