import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import type { Page } from 'playwright'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import LevelStage from '#models/level_stage'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'

/** Sends the request without following the redirect, so the flash survives for the next page. */
async function send(page: Page, method: 'PUT' | 'DELETE', url: string, body?: object) {
  await page.evaluate(
    async (request) => {
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      await fetch(request.url, {
        method: request.method,
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: request.body ? JSON.stringify(request.body) : undefined,
      })
    },
    { method, url, body }
  )
}

async function curriculumWithStages(organisationId: number, name: string, count: number) {
  const curriculum = await Curriculum.create({ organisationId, name, status: 'published' })
  const stages: CurriculumStage[] = []
  for (let index = 1; index <= count; index++) {
    stages.push(
      await CurriculumStage.create({
        curriculumId: curriculum.id,
        name: `Stage ${index}`,
        position: index,
      })
    )
  }
  return { curriculum, stages }
}

async function setup() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  const organisationId = school.organisationId
  const program = await ProgramFactory.merge({ name: 'Watersmart', organisationId }).create()
  const linkLevel = (name: string, curriculumId: number, stageCount: number) =>
    LevelFactory.merge({ programId: program.id, name, curriculumId, stageCount }).create()
  return { user, organisationId, linkLevel }
}

test.group('Curriculum editor with linked levels', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a used curriculum cannot be unpublished', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, organisationId, linkLevel } = await setup()
    const { curriculum } = await curriculumWithStages(organisationId, 'Watersmart', 4)
    await linkLevel('Watersmart - Gaia Half', curriculum.id, 2)
    await linkLevel('Watersmart - Gaia Full', curriculum.id, 4)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await send(page, 'PUT', urlFor('curricula.update', { id: curriculum.id }), {
      name: 'Watersmart',
      status: 'draft',
    })
    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertTextContains(
      'body',
      'Watersmart is used by Watersmart - Gaia Full, Watersmart - Gaia Half. Unlink those Levels first.'
    )
    await curriculum.refresh()
    assert.equal(curriculum.status, 'published')
  })

  test('a used curriculum cannot be deleted', async ({ visit, route, browserContext, assert }) => {
    const { user, organisationId, linkLevel } = await setup()
    const { curriculum } = await curriculumWithStages(organisationId, 'Watersmart', 4)
    await linkLevel('Watersmart - Gaia Half', curriculum.id, 2)
    await linkLevel('Watersmart - Gaia Full', curriculum.id, 4)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await send(page, 'DELETE', urlFor('curricula.destroy', { id: curriculum.id }))
    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertTextContains(
      'body',
      'Watersmart is used by Watersmart - Gaia Full, Watersmart - Gaia Half. Unlink those Levels first.'
    )
    assert.isNotNull(await Curriculum.find(curriculum.id))
  })

  test('a stage inside a level range cannot be deleted', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, organisationId, linkLevel } = await setup()
    const { curriculum, stages } = await curriculumWithStages(organisationId, 'Watersmart', 4)
    await linkLevel('Watersmart - Gaia Half', curriculum.id, 2)
    await linkLevel('Watersmart - Gaia Full', curriculum.id, 4)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await send(page, 'DELETE', urlFor('curriculum_stages.destroy', { id: stages[1].id }))
    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertTextContains(
      'body',
      'Stage 2 is used by Watersmart - Gaia Full, Watersmart - Gaia Half.'
    )
    assert.isNotNull(await CurriculumStage.find(stages[1].id))
  })

  test('renaming a curriculum stage renames linked Level stages', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, organisationId, linkLevel } = await setup()
    const { curriculum, stages } = await curriculumWithStages(organisationId, 'Watersmart', 3)
    const level = await linkLevel('Watersmart - Gaia Half', curriculum.id, 2)
    for (const stage of stages.slice(0, 2)) {
      await LevelStage.create({
        levelId: level.id,
        code: `L01ST0${stage.position}`,
        name: stage.name,
        position: stage.position,
        classesCount: 1,
        description: null,
      })
    }
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await send(page, 'PUT', urlFor('curriculum_stages.update', { id: stages[1].id }), {
      name: 'Improver',
    })

    const own = await LevelStage.query().where('levelId', level.id).orderBy('position')
    assert.deepEqual(
      own.map((stage) => stage.name),
      ['Stage 1', 'Improver']
    )
  })

  test('a stage cannot move into or out of a level range', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, organisationId, linkLevel } = await setup()
    const { curriculum, stages } = await curriculumWithStages(organisationId, 'Watersmart', 5)
    await linkLevel('Watersmart - Gaia Full', curriculum.id, 3)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    // Stage 3 later swaps with stage 4, which lies outside the Level's range.
    await send(page, 'PUT', urlFor('curriculum_stages.update', { id: stages[2].id }), {
      move: 'later',
    })
    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertTextContains(
      'body',
      'Moving this stage would change the stages Watersmart - Gaia Full uses.'
    )
    await stages[2].refresh()
    assert.equal(stages[2].position, 3)

    // Stage 1 later swaps with stage 2, both inside 1..3.
    await send(page, 'PUT', urlFor('curriculum_stages.update', { id: stages[0].id }), {
      move: 'later',
    })
    await stages[0].refresh()
    assert.equal(stages[0].position, 2)

    // The first stage cannot move earlier, which is a no-op rather than a refusal.
    await send(page, 'PUT', urlFor('curriculum_stages.update', { id: stages[1].id }), {
      move: 'earlier',
    })
    await stages[1].refresh()
    assert.equal(stages[1].position, 1)
  })

  test('a curriculum no level uses stays fully editable', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, organisationId, linkLevel } = await setup()
    const used = await curriculumWithStages(organisationId, 'Watersmart', 4)
    await linkLevel('Watersmart - Gaia Full', used.curriculum.id, 4)
    const free = await curriculumWithStages(organisationId, 'Spare', 3)
    await browserContext.loginAs(user)

    const page = await visit(route('curricula.show', { id: free.curriculum.id }))
    await send(page, 'PUT', urlFor('curriculum_stages.update', { id: free.stages[2].id }), {
      move: 'earlier',
    })
    await free.stages[2].refresh()
    assert.equal(free.stages[2].position, 2)

    await send(page, 'DELETE', urlFor('curriculum_stages.destroy', { id: free.stages[0].id }))
    assert.isNull(await CurriculumStage.find(free.stages[0].id))

    await send(page, 'PUT', urlFor('curricula.update', { id: free.curriculum.id }), {
      name: 'Spare',
      status: 'draft',
    })
    await free.curriculum.refresh()
    assert.equal(free.curriculum.status, 'draft')

    await send(page, 'DELETE', urlFor('curricula.destroy', { id: free.curriculum.id }))
    assert.isNull(await Curriculum.find(free.curriculum.id))
  })
})
