import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassLesson from '#models/curriculum_class_lesson'
import CurriculumClassLessonActivity from '#models/curriculum_class_lesson_activity'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SchoolActivity from '#models/school_activity'
import BankPackService from '#services/bank_pack_service'
import SchoolActivityBankService from '#services/school_activity_bank_service'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'
import db from '@adonisjs/lucid/services/db'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function placedClass(
  organisationId: number,
  name: string,
  durationMinutes = 30,
  curriculumName = 'Learn to Swim'
) {
  const curriculum = await Curriculum.create({ organisationId, name: curriculumName })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Stage name 1',
    position: 1,
  })
  const curriculumClass = await CurriculumClass.create({ organisationId, name, durationMinutes })
  const placement = await CurriculumStageClass.create({
    curriculumId: curriculum.id,
    curriculumStageId: stage.id,
    curriculumClassId: curriculumClass.id,
    position: 1,
  })
  return { curriculum, stage, curriculumClass, placement }
}

async function enableDefaultPack(organisationId: number) {
  const packs = new BankPackService()
  await packs.forOrganisation(organisationId)
  const pack = await db.from('bank_packs').first()
  await packs.enablePack(organisationId, pack.id)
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

async function eventually(check: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

async function titles(classId: number) {
  const lessons = await CurriculumClassLesson.query()
    .where('curriculumClassId', classId)
    .orderBy('position')
  return lessons.map((lesson) => lesson.title)
}

test.group('Curriculum lessons', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('add and reorder lessons', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { placement, curriculumClass } = await placedClass(school.organisationId, 'Floating')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByText('0 lessons', { exact: true }))

    await page.getByLabel('New lesson').fill('Lesson 1 Bubbles')
    await page.getByRole('button', { name: 'Add lesson' }).click()
    await page.assertVisible(page.getByText('1 lesson', { exact: true }))
    await page.getByLabel('New lesson').fill('Lesson 2 Float')
    await page.getByRole('button', { name: 'Add lesson' }).click()
    await page.assertVisible(page.getByText('2 lessons', { exact: true }))
    assert.deepEqual(await titles(curriculumClass.id), ['Lesson 1 Bubbles', 'Lesson 2 Float'])

    await page.assertVisible(page.getByText('2 lessons', { exact: true }))
    await page.assertVisible('text=2 × 30 min = 60 min')

    await page.getByRole('button', { name: 'Move lesson 2 up' }).click()
    // The page re-renders in the new order before the next click targets a row by number.
    await page.assertVisible(page.getByTestId('lesson-title-1').getByText('Lesson 2 Float'))
    assert.deepEqual(await titles(curriculumClass.id), ['Lesson 2 Float', 'Lesson 1 Bubbles'])

    await page.getByRole('button', { name: 'Edit lesson 1' }).click()
    await page.getByLabel('Lesson title').fill('Lesson 2 Float and glide')
    await page.getByRole('button', { name: 'Save lesson' }).click()
    await page.assertVisible('text=Lesson 2 Float and glide')
    assert.deepEqual(await titles(curriculumClass.id), [
      'Lesson 2 Float and glide',
      'Lesson 1 Bubbles',
    ])

    await page.getByRole('button', { name: 'Delete lesson 1' }).click()
    await page.assertVisible(page.getByText('1 lesson', { exact: true }))
    assert.deepEqual(await titles(curriculumClass.id), ['Lesson 1 Bubbles'])
    const remaining = await CurriculumClassLesson.query().where(
      'curriculumClassId',
      curriculumClass.id
    )
    assert.equal(remaining[0].position, 1)
  })

  test("lesson activities come from the organisation's activity bank", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { user: otherUser, school: otherSchool } = await administrator()
    void otherUser
    await enableDefaultPack(school.organisationId)
    await enableDefaultPack(otherSchool.organisationId)
    const { placement } = await placedClass(school.organisationId, 'Floating')
    const lesson = await CurriculumClassLesson.create({
      curriculumClassId: placement.curriculumClassId,
      title: 'Lesson 1 Bubbles',
      position: 1,
    })
    const mine = await SchoolActivity.query()
      .where('organisationId', school.organisationId)
      .where('name', 'Tread and Talk')
      .firstOrFail()
    const foreign = await SchoolActivity.query()
      .where('organisationId', otherSchool.organisationId)
      .where('name', 'Tread and Talk')
      .firstOrFail()
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.getByRole('button', { name: 'Show lesson 1' }).click()
    await page.assertVisible('text=No activities yet')
    await page.getByLabel('Search activities').fill('Tread')
    await page.getByRole('button', { name: 'Add activity Tread and Talk' }).click()
    await page.assertVisible(page.getByTestId(`lesson-activities-${lesson.id}`))
    await page.assertVisible(
      page.getByTestId(`lesson-activities-${lesson.id}`).getByText('Tread and Talk')
    )

    // A second activity, to reorder against.
    const bank = await new SchoolActivityBankService().forOrganisation(school.organisationId)
    const other = bank
      .flatMap((category) => category.activities)
      .find((activity) => activity.name !== 'Tread and Talk')!
    await page.getByLabel('Search activities').fill(other.name)
    await page.getByRole('button', { name: `Add activity ${other.name}`, exact: true }).click()
    await page.assertVisible(
      page.getByTestId(`lesson-activities-${lesson.id}`).getByText(other.name, { exact: true })
    )

    const order = async () =>
      (
        await CurriculumClassLessonActivity.query()
          .where('curriculumClassLessonId', lesson.id)
          .orderBy('position')
      ).map((row) => row.schoolActivityId)
    assert.deepEqual(await order(), [mine.id, other.id])

    await page.getByRole('button', { name: `Move activity up ${other.name}`, exact: true }).click()
    await eventually(async () => (await order())[0] === other.id)
    assert.deepEqual(await order(), [other.id, mine.id])

    // Another organisation's activity, posted directly, is refused with no row.
    const url = `/curriculum-class-lessons/${lesson.id}/activities`
    const refused = await sendJson(page, 'POST', url, { schoolActivityId: foreign.id })
    assert.equal(refused.status, 404)
    assert.deepEqual(await order(), [other.id, mine.id])

    await page.getByRole('button', { name: 'Remove activity Tread and Talk' }).click()
    await page.assertVisible(
      page.getByTestId(`lesson-activities-${lesson.id}`).getByText(other.name, { exact: true })
    )
    assert.deepEqual(await order(), [other.id])
    const kept = await CurriculumClassLessonActivity.query().where(
      'curriculumClassLessonId',
      lesson.id
    )
    assert.equal(kept[0].position, 1)
  })

  test('curriculum totals', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { curriculum, stage, curriculumClass, placement } = await placedClass(
      school.organisationId,
      'Floating',
      30
    )
    const second = await CurriculumClass.create({
      organisationId: school.organisationId,
      name: 'Kicking',
      durationMinutes: 45,
    })
    await CurriculumStageClass.create({
      curriculumId: curriculum.id,
      curriculumStageId: stage.id,
      curriculumClassId: second.id,
      position: 2,
    })
    // An unplaced class's lessons are not counted.
    const unplaced = await CurriculumClass.create({
      organisationId: school.organisationId,
      name: 'Unplaced',
      durationMinutes: 60,
    })
    for (const [classId, count] of [
      [curriculumClass.id, 2],
      [second.id, 1],
      [unplaced.id, 3],
    ]) {
      for (let index = 1; index <= count; index++) {
        await CurriculumClassLesson.create({
          curriculumClassId: classId,
          title: `Lesson ${index}`,
          position: index,
        })
      }
    }
    await browserContext.loginAs(user)

    // 2 x 30 + 1 x 45 = 105 min over 3 lessons.
    const show = await visit(route('curricula.show', { id: curriculum.id }))
    await show.assertVisible(show.getByTestId('stat-lessons').getByText('3', { exact: true }))
    await show.assertVisible(
      show.getByTestId('stat-total-time').getByText('1.8 h', { exact: true })
    )

    const stagePage = await visit(route('curriculum_stages.show', { id: stage.id }))
    await stagePage.assertVisible('text=30 min · 2 lessons ·')
    await stagePage.assertVisible('text=45 min · 1 lesson ·')

    const classPage = await visit(route('curriculum_placements.show', { id: placement.id }))
    await classPage.assertVisible(classPage.getByText('2 lessons', { exact: true }))
  })

  test('the design Generate lessons button is not shown', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { placement } = await placedClass(school.organisationId, 'Floating')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByText('0 lessons', { exact: true }))
    assert.equal(await page.getByText('Generate lessons').count(), 0)
  })

  test('lesson routes are scoped to the organisation', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { school: otherSchool } = await administrator()
    await enableDefaultPack(school.organisationId)
    await enableDefaultPack(otherSchool.organisationId)
    const mine = await placedClass(school.organisationId, 'Floating')
    const foreign = await placedClass(otherSchool.organisationId, 'Foreign', 30, 'Foreign Plan')
    const foreignLesson = await CurriculumClassLesson.create({
      curriculumClassId: foreign.curriculumClass.id,
      title: 'Foreign lesson',
      position: 1,
    })
    const foreignActivity = await SchoolActivity.query()
      .where('organisationId', otherSchool.organisationId)
      .where('name', 'Tread and Talk')
      .firstOrFail()
    const foreignRow = await CurriculumClassLessonActivity.create({
      curriculumClassLessonId: foreignLesson.id,
      schoolActivityId: foreignActivity.id,
      position: 1,
    })
    const myLesson = await CurriculumClassLesson.create({
      curriculumClassId: mine.curriculumClass.id,
      title: 'My lesson',
      position: 1,
    })
    const myActivity = await SchoolActivity.query()
      .where('organisationId', school.organisationId)
      .where('name', 'Tread and Talk')
      .firstOrFail()
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: mine.placement.id }))

    // The same requests succeed against my own rows, so the 404s below are ownership.
    const added = await sendJson(
      page,
      'POST',
      `/curriculum-classes/${mine.curriculumClass.id}/lessons`,
      { title: 'Added by me' }
    )
    assert.equal(added.status, 0)
    assert.deepEqual(await titles(mine.curriculumClass.id), ['My lesson', 'Added by me'])
    const addedActivity = await sendJson(
      page,
      'POST',
      `/curriculum-class-lessons/${myLesson.id}/activities`,
      { schoolActivityId: myActivity.id }
    )
    assert.equal(addedActivity.status, 0)
    assert.lengthOf(
      await CurriculumClassLessonActivity.query().where('curriculumClassLessonId', myLesson.id),
      1
    )

    // Another organisation's class: no lesson is stored.
    const store = await sendJson(
      page,
      'POST',
      `/curriculum-classes/${foreign.curriculumClass.id}/lessons`,
      { title: 'Sneaky' }
    )
    assert.equal(store.status, 404)
    assert.deepEqual(await titles(foreign.curriculumClass.id), ['Foreign lesson'])

    // Another organisation's lesson: update and destroy are 404, the row is kept.
    const update = await sendJson(page, 'PUT', `/curriculum-class-lessons/${foreignLesson.id}`, {
      title: 'Hijacked',
    })
    assert.equal(update.status, 404)
    const destroy = await sendJson(
      page,
      'DELETE',
      `/curriculum-class-lessons/${foreignLesson.id}`,
      {}
    )
    assert.equal(destroy.status, 404)
    assert.deepEqual(await titles(foreign.curriculumClass.id), ['Foreign lesson'])

    // An activity into another organisation's lesson: 404, no row.
    const storeActivity = await sendJson(
      page,
      'POST',
      `/curriculum-class-lessons/${foreignLesson.id}/activities`,
      { schoolActivityId: myActivity.id }
    )
    assert.equal(storeActivity.status, 404)
    assert.lengthOf(
      await CurriculumClassLessonActivity.query().where(
        'curriculumClassLessonId',
        foreignLesson.id
      ),
      1
    )

    // Another organisation's lesson activity: update and destroy are 404, the row is kept.
    const move = await sendJson(page, 'PUT', `/curriculum-lesson-activities/${foreignRow.id}`, {
      move: 'later',
    })
    assert.equal(move.status, 404)
    const remove = await sendJson(
      page,
      'DELETE',
      `/curriculum-lesson-activities/${foreignRow.id}`,
      {}
    )
    assert.equal(remove.status, 404)
    assert.lengthOf(
      await CurriculumClassLessonActivity.query().where(
        'curriculumClassLessonId',
        foreignLesson.id
      ),
      1
    )
  })
})
