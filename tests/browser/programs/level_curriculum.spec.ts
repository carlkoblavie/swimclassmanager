import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import { LevelFactory } from '#database/factories/level_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import SkillBankSkill from '#models/skill_bank_skill'
import { SkillBankFamilyKey } from '#values/skill_bank_family'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'

async function setup(role: RoleName = RoleName.ADMINISTRATOR) {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, role)
  const organisationId = school.organisationId

  const curriculum = await Curriculum.create({
    organisationId,
    name: 'Watersmart',
    status: 'published',
  })
  const stages: CurriculumStage[] = []
  for (const [index, name] of ['Starter', 'Improver', 'Survivor', 'Swimmer'].entries()) {
    stages.push(
      await CurriculumStage.create({ curriculumId: curriculum.id, name, position: index + 1 })
    )
  }
  const waterConfidence = await CurriculumClass.create({
    organisationId,
    name: 'Water Confidence WTS001',
    durationMinutes: 30,
  })
  await CurriculumStageClass.create({
    curriculumId: curriculum.id,
    curriculumStageId: stages[0].id,
    curriculumClassId: waterConfidence.id,
    position: 1,
  })
  await Curriculum.create({ organisationId, name: 'Draft Plan', status: 'draft' })

  const program = await ProgramFactory.merge({ name: 'Watersmart', organisationId }).create()
  const level = await LevelFactory.merge({
    programId: program.id,
    name: 'Watersmart - Gaia Half',
  }).create()
  return { user, curriculum, level, organisationId }
}
const setupWithOrg = setup

test.group('Level curriculum', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a manager links a level to a curriculum and sees its stages', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, curriculum, level } = await setup()
    await browserContext.loginAs(user)

    const page = await visit(route('levels.show', { id: level.id }))
    const picker = page.getByLabel('Curriculum', { exact: true })
    await picker.waitFor()
    const options = await picker.locator('option').allInnerTexts()
    assert.includeMembers(options, ['No curriculum', 'Watersmart'])
    assert.notInclude(options, 'Draft Plan')

    await picker.selectOption({ label: 'Watersmart' })
    await page.getByLabel('2  Improver').check()
    await page.getByRole('button', { name: 'Save curriculum' }).click()

    await page.assertTextContains('body', 'Level linked to Watersmart, stages 1–2.')
    await page.assertTextContains('body', 'Starter')
    await page.assertTextContains('body', 'Water Confidence WTS001')
    await page.assertTextContains('body', 'Improver')
    const edit = page.getByRole('link', { name: 'Edit in Curriculum' })
    assert.include(
      (await edit.getAttribute('href'))!,
      urlFor('curricula.show', { id: curriculum.id })
    )

    const linked = await Level.findOrFail(level.id)
    assert.equal(linked.curriculumId, curriculum.id)
    assert.equal(linked.stageCount, 2)

    await page.getByLabel('Curriculum', { exact: true }).selectOption({ label: 'No curriculum' })
    await page.getByRole('button', { name: 'Save curriculum' }).click()
    await page.assertTextContains('body', 'Level unlinked from its curriculum.')
    assert.lengthOf(await LevelStage.query().where('levelId', level.id), 2)
    await page.assertNotExists('text=Water Confidence WTS001')
    const unlinked = await Level.findOrFail(level.id)
    assert.isNull(unlinked.curriculumId)
    assert.isNull(unlinked.stageCount)
  })

  test('a linked level still shows its own stages and classes', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, curriculum, level } = await setup()
    await LevelStage.create({
      levelId: level.id,
      code: 'L01ST01',
      name: 'Starter',
      position: 1,
      classesCount: 4,
      description: null,
    })
    await level.merge({ curriculumId: curriculum.id, stageCount: 1 }).save()
    await browserContext.loginAs(user)

    const page = await visit(route('levels.show', { id: level.id }))
    await page.assertTextContains('body', 'Starter')
    await page.assertVisible(page.getByRole('button', { name: 'Add class' }))
    assert.isAbove(await page.getByText('Starter').count(), 1)
  })

  async function linkedWithClass() {
    const { user, curriculum, level, organisationId } = await setupWithOrg()
    const stage = await CurriculumStage.query()
      .where('curriculumId', curriculum.id)
      .where('position', 1)
      .firstOrFail()
    const placed = await CurriculumClass.create({
      organisationId,
      name: 'Water confidence',
      durationMinutes: 30,
    })
    await CurriculumStageClass.create({
      curriculumId: curriculum.id,
      curriculumStageId: stage.id,
      curriculumClassId: placed.id,
      position: 2,
    })
    for (const name of ['Blow bubbles', 'Float on back']) {
      const skill = await SkillBankSkill.create({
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
      await placed.related('skills').attach([skill.id])
    }
    await LevelStage.create({
      levelId: level.id,
      code: 'L01ST01',
      name: 'Starter',
      position: 1,
      classesCount: 1,
      description: null,
    })
    await level.merge({ curriculumId: curriculum.id, stageCount: 1 }).save()
    return { user, level }
  }

  test("program page lists a linked stage's curriculum classes", async ({
    visit,
    route,
    browserContext,
  }) => {
    const { user } = await linkedWithClass()
    await browserContext.loginAs(user)

    const page = await visit(route('programs.index'))
    await page.getByRole('button', { name: /Starter/ }).click()
    await page.assertTextContains('body', 'CURRICULUM CLASSES')
    await page.assertTextContains('body', 'Water confidence')
    await page.assertTextContains('body', '2 skills')
  })

  test('level page shows curriculum classes inside the stage card', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { user, level } = await linkedWithClass()
    await browserContext.loginAs(user)

    const page = await visit(route('levels.show', { id: level.id }))
    await page.assertTextContains('body', 'CURRICULUM CLASSES')
    await page.assertTextContains('body', '1.2 Water confidence')
    await page.assertTextContains('body', '2 skills')
    // The panel no longer repeats the stage list ("1. Starter" was its card heading).
    await page.assertNotExists('text=1. Starter')
  })

  test('a refused link shows the reason and changes nothing', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, level } = await setup()
    await LevelStage.create({
      levelId: level.id,
      code: 'L01ST01',
      name: 'Starter',
      position: 1,
      classesCount: 4,
      description: null,
    })
    const second = await LevelStage.create({
      levelId: level.id,
      code: 'L01ST02',
      name: 'Improver',
      position: 2,
      classesCount: 4,
      description: null,
    })
    await SwimmingClassFactory.merge({
      levelId: level.id,
      levelStageId: second.id,
      name: 'Tue 4pm',
    }).create()
    await browserContext.loginAs(user)

    const page = await visit(route('levels.show', { id: level.id }))
    await page.getByLabel('Curriculum', { exact: true }).selectOption({ label: 'Watersmart' })
    await page.getByLabel('1  Starter').check()
    await page.getByRole('button', { name: 'Save curriculum' }).click()

    await page.assertTextContains(
      'body',
      'Stage 2 (Improver) has scheduled classes: Tue 4pm. Move or delete those classes first.'
    )
    const fresh = await Level.findOrFail(level.id)
    assert.isNull(fresh.curriculumId)
    assert.lengthOf(await LevelStage.query().where('levelId', level.id), 2)
  })

  test('a teacher cannot change a level curriculum', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, curriculum, level } = await setup(RoleName.TEACHER)
    await browserContext.loginAs(user)

    const page = await visit(route('programs.index'))
    const status = await sendPageRequest(
      page,
      'PUT',
      urlFor('level_curricula.update', { id: level.id }),
      { curriculumId: curriculum.id, stageCount: 1 }
    )
    // Access-denied responses are rendered as not found in this app.
    assert.equal(status, 404)
    const fresh = await Level.findOrFail(level.id)
    assert.isNull(fresh.curriculumId)
  })

  test('program page has no Add stage and shows the curriculum link', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { user, curriculum, level } = await setup()
    await level.merge({ curriculumId: curriculum.id, stageCount: 2 }).save()
    await browserContext.loginAs(user)

    const page = await visit(route('programs.index'))
    await page.assertTextContains('body', 'Stages from Watersmart, 1–2 of 4')
    await page.assertNotExists(page.getByRole('button', { name: 'Add stage' }))
  })

  test('editing a program links a level to a curriculum', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, level } = await setup()
    await browserContext.loginAs(user)

    const page = await visit(route('programs.edit', { id: level.programId }))
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByLabel('Curriculum', { exact: true }).selectOption({ label: 'Watersmart' })
    await page.getByLabel('2  Improver').check()
    await page.getByRole('button', { name: 'Save level' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.assertPath(route('programs.index'))

    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.stageCount, 2)
    const stages = await LevelStage.query().where('levelId', level.id).orderBy('position')
    assert.deepEqual(
      stages.map((stage) => stage.name),
      ['Starter', 'Improver']
    )
  })

  test('the stage checklist lists curriculum stages by name and keeps them 1..N', async ({
    visit,
    route,
    browserContext,
    assert,
  }) => {
    const { user, level } = await setup()
    await browserContext.loginAs(user)

    const page = await visit(route('levels.show', { id: level.id }))
    await page.getByLabel('Curriculum', { exact: true }).selectOption({ label: 'Watersmart' })
    for (const label of ['1  Starter', '2  Improver', '3  Survivor', '4  Swimmer']) {
      await page.assertVisible(page.getByLabel(label))
    }

    await page.getByLabel('3  Survivor').check()
    for (const label of ['1  Starter', '2  Improver', '3  Survivor']) {
      assert.isTrue(await page.getByLabel(label).isChecked())
    }
    assert.isFalse(await page.getByLabel('4  Swimmer').isChecked())

    await page.getByLabel('2  Improver').uncheck()
    assert.isTrue(await page.getByLabel('1  Starter').isChecked())
    assert.isFalse(await page.getByLabel('2  Improver').isChecked())
    assert.isFalse(await page.getByLabel('3  Survivor').isChecked())

    await page.getByRole('button', { name: 'Save curriculum' }).click()
    await page.assertTextContains('body', 'Level linked to Watersmart')
    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.stageCount, 1)
  })

  test('the level page previews stages a save would remove', async ({
    visit,
    route,
    browserContext,
  }) => {
    const { user, curriculum, level } = await setup()
    for (const [index, name] of ['Starter', 'Improver', 'Survivor'].entries()) {
      await LevelStage.create({
        levelId: level.id,
        code: `L01ST0${index + 1}`,
        name,
        position: index + 1,
        classesCount: 1,
        description: null,
      })
    }
    await level.merge({ curriculumId: curriculum.id, stageCount: 3 }).save()
    await browserContext.loginAs(user)

    const page = await visit(route('levels.show', { id: level.id }))
    await page.getByLabel('Curriculum', { exact: true }).waitFor()
    await page.assertNotExists('text=Saving will remove:')

    await page.getByLabel('2  Improver').uncheck()
    await page.assertTextContains('body', 'Saving will remove: Improver, Survivor')
  })

  test('an unlinked level shows its stages read-only', async ({ visit, route, browserContext }) => {
    const { user, level } = await setup()
    await LevelStage.create({
      levelId: level.id,
      code: 'L01ST01',
      name: 'Bubbles',
      position: 1,
      classesCount: 1,
      description: null,
    })
    await browserContext.loginAs(user)

    const page = await visit(route('programs.edit', { id: level.programId }))
    await page.assertTextContains('body', 'Bubbles')
    await page.assertTextContains('body', 'No curriculum yet')
    await page.assertNotExists(page.getByRole('button', { name: 'Add stage' }))
    await page.assertNotExists(page.getByLabel('Stage name'))
  })
})
