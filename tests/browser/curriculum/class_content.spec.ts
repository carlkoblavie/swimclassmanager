import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassGoal from '#models/curriculum_class_goal'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SkillBankSkill from '#models/skill_bank_skill'
import SkillBankService from '#services/skill_bank_service'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function placedClass(organisationId: number, name: string, curriculumName = 'Learn to Swim') {
  const curriculum = await Curriculum.create({ organisationId, name: curriculumName })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Stage name 1',
    position: 1,
  })
  const curriculumClass = await CurriculumClass.create({
    organisationId,
    name,
    durationMinutes: 30,
    lessonsCount: 8,
  })
  const placement = await CurriculumStageClass.create({
    curriculumId: curriculum.id,
    curriculumStageId: stage.id,
    curriculumClassId: curriculumClass.id,
    position: 1,
  })
  return { curriculum, stage, curriculumClass, placement }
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

test.group('Curriculum class content', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('add, edit and delete goals', async ({ assert, visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { placement, curriculumClass } = await placedClass(
      school.organisationId,
      'Floating basics'
    )
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByText('0 goals', { exact: true }))

    await page.getByLabel('New goal').fill('Floats on the back for 5 seconds')
    await page.getByRole('button', { name: 'Add goal' }).click()
    await page.assertVisible(page.getByText('1 goal', { exact: true }))
    await page.getByLabel('New goal').fill('Floats on the front for 5 seconds')
    await page.getByRole('button', { name: 'Add goal' }).click()
    await page.assertVisible(page.getByText('2 goals', { exact: true }))
    await page.assertVisible('text=Floats on the front for 5 seconds')

    await page.getByRole('button', { name: 'Edit goal 1' }).click()
    await page.getByLabel('Goal text').fill('Floats on the back for 10 seconds')
    await page.getByRole('button', { name: 'Save goal' }).click()
    await page.assertVisible('text=Floats on the back for 10 seconds')

    let goals = await CurriculumClassGoal.query()
      .where('curriculumClassId', curriculumClass.id)
      .orderBy('position')
    assert.deepEqual(
      goals.map((goal) => goal.text),
      ['Floats on the back for 10 seconds', 'Floats on the front for 5 seconds']
    )

    await page.getByRole('button', { name: 'Delete goal 1' }).click()
    await page.assertVisible(page.getByText('1 goal', { exact: true }))
    await page.assertNotVisible(page.getByText('Floats on the back for 10 seconds'))

    goals = await CurriculumClassGoal.query().where('curriculumClassId', curriculumClass.id)
    assert.lengthOf(goals, 1)
    assert.equal(goals[0].position, 1)
  })

  test('add skills from the organisation bank', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { user: otherUser, school: otherSchool } = await administrator()
    void otherUser
    const { placement, curriculumClass } = await placedClass(
      school.organisationId,
      'Floating basics'
    )
    // "Front float" is one of the global default skills every organisation sees.
    const visible = await new SkillBankService().forOrganisation(school.organisationId)
    const front = visible.find((skill) => skill.name === 'Front float')!
    const foreign = await bankSkill(otherSchool.organisationId, 'Foreign skill')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.assertVisible(page.getByText('0 total', { exact: true }))
    await page.getByLabel('Search skills').fill('Front')
    await page.getByRole('button', { name: 'Add Front float' }).click()
    await page.assertVisible(page.getByText('1 total', { exact: true }))
    await page.assertVisible(page.getByTestId('covered-skills').getByText('Front float'))

    const links = await CurriculumClassSkill.query().where('curriculumClassId', curriculumClass.id)
    assert.lengthOf(links, 1)
    assert.equal(links[0].skillBankSkillId, front.id)

    // Another organisation's skill posted directly is refused.
    const url = urlFor('curriculum_class_skills.store', { classId: curriculumClass.id })
    assert.equal(await postJson(page, url, { skillBankSkillId: foreign.id }), 404)
    assert.lengthOf(
      await CurriculumClassSkill.query().where('curriculumClassId', curriculumClass.id),
      1
    )

    await page.getByRole('button', { name: 'Remove Front float' }).click()
    await page.assertVisible(page.getByText('0 total', { exact: true }))
    assert.lengthOf(await CurriculumClassSkill.all(), 0)
  })

  test('renaming to an existing class name is refused', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { placement, curriculumClass } = await placedClass(school.organisationId, 'Kicking')
    await CurriculumClass.create({
      organisationId: school.organisationId,
      name: 'Floating basics',
      durationMinutes: 30,
      lessonsCount: 8,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.getByRole('button', { name: 'Edit details' }).click()
    await page.getByLabel('Name').fill('floating BASICS')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible('text=A class with this name already exists in the library.')

    await curriculumClass.refresh()
    assert.equal(curriculumClass.name, 'Kicking')
  })

  test('the minutes pill saves the duration when it loses focus', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { placement, curriculumClass } = await placedClass(school.organisationId, 'Kicking')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    const pill = page.getByLabel('Duration in minutes')
    await pill.fill('50')
    await pill.press('Tab')
    await page.assertVisible('text=Class saved.')
    await page.assertVisible(page.getByText('50 min', { exact: true }))
    await curriculumClass.refresh()
    assert.equal(curriculumClass.durationMinutes, 50)

    // A value the server refuses shows its error under the pill and is not saved.
    // Drop the browser's own range check so the request reaches the server.
    // Runs in the browser; the server tsconfig has no DOM lib.
    await pill.evaluate((input) => {
      const field = input as unknown as { removeAttribute(name: string): void }
      field.removeAttribute('min')
      field.removeAttribute('max')
    })
    await pill.fill('0')
    await pill.press('Tab')
    await page.assertVisible(page.locator('#durationMinutes-error'))
    await curriculumClass.refresh()
    assert.equal(curriculumClass.durationMinutes, 50)
  })

  test('editing a shared class changes it in every curriculum', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const first = await placedClass(school.organisationId, 'Floating basics', 'A')
    const secondCurriculum = await Curriculum.create({
      organisationId: school.organisationId,
      name: 'B',
    })
    await CurriculumStage.create({
      curriculumId: secondCurriculum.id,
      name: 'One',
      position: 1,
    })
    const secondStage = await CurriculumStage.create({
      curriculumId: secondCurriculum.id,
      name: 'Two',
      position: 2,
    })
    await CurriculumStageClass.create({
      curriculumId: secondCurriculum.id,
      curriculumStageId: secondStage.id,
      curriculumClassId: first.curriculumClass.id,
      position: 1,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: first.placement.id }))
    await page.assertVisible(page.getByText('A · 1.1', { exact: true }))
    await page.assertVisible(page.getByText('B · 2.1', { exact: true }))

    await page.getByRole('button', { name: 'Edit details' }).click()
    await page.getByLabel('Name').fill('Floating foundations')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertVisible(page.getByRole('heading', { name: '1.1 Floating foundations' }))

    await page.goto(route('curriculum_stages.show', { id: secondStage.id }))
    await page.assertVisible(page.getByText('2.1 Floating foundations', { exact: true }).first())
    assert.equal((await first.curriculumClass.refresh()).name, 'Floating foundations')
  })

  test('the edit drawer saves name, objective, goals, skills and entry in one step', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { placement, curriculumClass } = await placedClass(
      school.organisationId,
      'Floating basics'
    )
    const entry = await CurriculumClass.create({
      organisationId: school.organisationId,
      name: 'Water Confidence WTS001',
      durationMinutes: 30,
      lessonsCount: 8,
    })
    const kept = await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      text: 'Float unaided',
      position: 1,
    })
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      text: 'Old goal',
      position: 2,
    })
    const oldSkill = await bankSkill(school.organisationId, 'Old skill')
    await CurriculumClassSkill.create({
      curriculumClassId: curriculumClass.id,
      skillBankSkillId: oldSkill.id,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_placements.show', { id: placement.id }))
    await page.getByRole('button', { name: 'Edit details' }).click()
    const drawer = page.getByRole('dialog')
    // It opens on the class as saved.
    assert.equal(await drawer.getByLabel('Class name').inputValue(), 'Floating basics')
    await page.assertVisible(drawer.getByText('Old goal'))

    await drawer.getByLabel('Class name').fill('Floating foundations')
    await drawer.getByLabel('Main objective').fill('Float on the front for five seconds')
    await drawer.getByRole('button', { name: 'Remove goal Old goal' }).click()
    await drawer.getByLabel('New goal').fill('Recover to standing')
    await drawer.getByLabel('New goal').press('Enter')
    await drawer.getByRole('combobox', { name: 'Entry (pre-requisite)' }).click()
    await page.getByRole('option', { name: 'Water Confidence WTS001' }).click()
    // Swap the old skill for "Front float", one of the global defaults.
    const skills = drawer.getByRole('combobox', { name: 'Other skills' })
    await skills.click()
    await skills.press('Backspace')
    await skills.fill('Front fl')
    await page.getByRole('option', { name: 'Front float' }).click()
    await skills.press('Escape')
    await drawer.getByRole('button', { name: 'Save changes' }).click()

    await page.assertVisible(page.getByRole('heading', { name: '1.1 Floating foundations' }))
    await curriculumClass.refresh()
    assert.equal(curriculumClass.mainObjective, 'Float on the front for five seconds')
    const goals = await CurriculumClassGoal.query()
      .where('curriculumClassId', curriculumClass.id)
      .orderBy('position')
    assert.deepEqual(
      goals.map((goal) => goal.text),
      ['Float unaided', 'Recover to standing']
    )
    // The kept goal keeps its row.
    assert.equal(goals[0].id, kept.id)
    await curriculumClass.load('skills')
    await curriculumClass.load('prerequisites')
    assert.deepEqual(
      curriculumClass.skills.map((skill) => skill.name),
      ['Front float']
    )
    assert.deepEqual(
      curriculumClass.prerequisites.map((prerequisite) => prerequisite.id),
      [entry.id]
    )
  })

  test('stage list counts goals and skills', async ({ visit, route, browserContext }) => {
    const { user, school } = await administrator()
    const { stage, curriculumClass } = await placedClass(school.organisationId, 'Floating basics')
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      text: 'One',
      position: 1,
    })
    await CurriculumClassGoal.create({
      curriculumClassId: curriculumClass.id,
      text: 'Two',
      position: 2,
    })
    const skill = await bankSkill(school.organisationId, 'Front float')
    await CurriculumClassSkill.create({
      curriculumClassId: curriculumClass.id,
      skillBankSkillId: skill.id,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stage.id }))
    await page.assertVisible('text=30 min · 8 lessons · 2 goals · 1 skill')
  })
})
