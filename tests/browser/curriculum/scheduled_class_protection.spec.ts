import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import type { Page } from 'playwright'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumClass from '#models/curriculum_class'
import Term from '#models/term'
import SwimmingClass from '#models/swimming_class'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { RoleName } from '#values/role'
import { DateTime } from 'luxon'

/** Sends the request without following the redirect, so the flash survives for the next page. */
async function sendDelete(page: Page, url: string) {
  await page.evaluate(async (target) => {
    const { document } = globalThis as unknown as { document: { cookie: string } }
    const xsrf = document.cookie
      .split('; ')
      .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
      ?.slice('XSRF-TOKEN='.length)
    await fetch(target, {
      method: 'DELETE',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/html',
        'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
      },
    })
  }, url)
}

async function setup(scheduled: boolean) {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id, name: 'Gaia' }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  const seeded = await seedLinkedLevel(school)
  const { term } = await seedSwimYear(school)
  if (scheduled) {
    await SwimmingClass.create({
      schoolId: school.id,
      levelId: seeded.level.id,
      levelStageId: seeded.levelStages[0].id,
      termId: term.id,
      curriculumClassId: seeded.curriculumClasses[0][0].id,
      code: 'ST01CL01',
      name: 'Water Confidence WTS001',
      durationMinutes: 30,
      location: null,
    })
  }
  return { user, school, term, ...seeded }
}

test.group('Curriculum editor protects scheduled classes', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('removing a placed class that a scheduled class runs is refused', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, level, school, curriculum, curriculumStages } = await setup(true)
    await browserContext.loginAs(user)
    const placement = await CurriculumStageClass.query()
      .where('curriculumStageId', curriculumStages[0].id)
      .orderBy('position')
      .firstOrFail()

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await sendDelete(page, urlFor('curriculum_placements.destroy', { id: placement.id }))
    await page.goto(route('curriculum_stages.show', { id: curriculumStages[0].id }))
    await page.assertTextContains(
      'body',
      `Scheduled in ${level.name} at ${school.name} — it can't be removed from this stage.`
    )
    assert.isNotNull(await CurriculumStageClass.find(placement.id))
  })

  test('removing a placed class nobody schedules still works', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, curriculum, curriculumStages } = await setup(true)
    await browserContext.loginAs(user)
    const placement = await CurriculumStageClass.query()
      .where('curriculumStageId', curriculumStages[0].id)
      .orderBy('position', 'desc')
      .firstOrFail()

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await sendDelete(page, urlFor('curriculum_placements.destroy', { id: placement.id }))
    assert.isNull(await CurriculumStageClass.find(placement.id))
  })

  test('deleting a curriculum class that is scheduled is refused', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, level, school, curriculum, curriculumClasses } = await setup(true)
    await browserContext.loginAs(user)
    const target = curriculumClasses[0][0]

    const page = await visit(route('curricula.show', { id: curriculum.id }))
    await sendDelete(page, urlFor('curriculum_classes.destroy', { id: target.id }))
    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertTextContains(
      'body',
      `Scheduled in ${level.name} at ${school.name} \u2014 it can't be deleted.`
    )
    assert.isNotNull(await CurriculumClass.find(target.id))
  })

  test('only the curriculum a scheduled Level uses is protected', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, school, curriculum, curriculumClasses } = await setup(true)
    const other = await seedLinkedLevel(school, {
      classNamesByStage: [['Water Confidence WTS001']],
    })
    await browserContext.loginAs(user)
    const target = curriculumClasses[0][0]
    const placementIn = (curriculumId: number) =>
      CurriculumStageClass.query()
        .where('curriculumId', curriculumId)
        .where('curriculumClassId', target.id)
        .firstOrFail()
    const inOther = await placementIn(other.curriculum.id)
    const inScheduled = await placementIn(curriculum.id)

    const page = await visit(route('curricula.show', { id: other.curriculum.id }))
    await sendDelete(page, urlFor('curriculum_placements.destroy', { id: inOther.id }))
    assert.isNull(await CurriculumStageClass.find(inOther.id))

    await sendDelete(page, urlFor('curriculum_placements.destroy', { id: inScheduled.id }))
    assert.isNotNull(await CurriculumStageClass.find(inScheduled.id))
  })

  test('two instances at one Level and school name it once', async ({ assert }) => {
    const { level, school, term, levelStages, curriculum, curriculumClasses } = await setup(true)
    const nextTerm = await Term.create({
      swimYearId: term.swimYearId,
      name: 'Term 2',
      position: 2,
      startsOn: term.startsOn,
      endsOn: term.endsOn,
    })
    await SwimmingClass.create({
      schoolId: school.id,
      levelId: level.id,
      levelStageId: levelStages[0].id,
      termId: nextTerm.id,
      curriculumClassId: curriculumClasses[0][0].id,
      code: 'ST01CL02',
      name: 'Water Confidence WTS001',
      durationMinutes: 30,
      location: null,
    })
    const message = await new CurriculumOutlineService().scheduledUseRefusal(
      curriculum.id,
      curriculumClasses[0][0].id,
      'deleted'
    )
    assert.equal(
      message,
      `Scheduled in ${level.name} at ${school.name} \u2014 it can't be deleted.`
    )
  })

  test('a cancelled instance does not block removing the placement, but blocks deleting the class', async ({
    assert,
  }) => {
    const { level, school, curriculum, curriculumClasses } = await setup(true)
    const target = curriculumClasses[0][0]
    await SwimmingClass.query()
      .where('curriculumClassId', target.id)
      .update({ cancelledAt: DateTime.now().toSQL() })
    const outline = new CurriculumOutlineService()

    assert.isNull(
      await outline.scheduledUseRefusal(curriculum.id, target.id, 'removed from this stage')
    )
    // The cancelled instance still references the class: deleting it stays refused.
    assert.equal(
      await outline.scheduledUseRefusal(null, target.id, 'deleted'),
      `Scheduled in ${level.name} at ${school.name} \u2014 it can't be deleted.`
    )
  })
})
