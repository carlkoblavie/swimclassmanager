import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { urlFor } from '@adonisjs/core/services/url_builder'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import { seedRoles, joinSchool, sendPageRequest } from '#tests/helpers'
import { RoleName } from '#values/role'
import { SkillBankFamilyKey } from '#values/skill_bank_family'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

async function stageWithClass(organisationId: number) {
  const curriculum = await Curriculum.create({ organisationId, name: 'Learn to Swim' })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Water entry',
    position: 1,
  })
  const curriculumClass = await CurriculumClass.create({
    organisationId,
    name: 'Kicking',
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

test.group('Curriculum stage skills', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('skills to cover are ticked off as classes cover them', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { stage, placement } = await stageWithClass(school.organisationId)
    await bankSkill(school.organisationId, 'Bubbles')
    await browserContext.loginAs(user)

    const page = await visit(route('curriculum_stages.show', { id: stage.id }))
    const panel = page.getByTestId('stage-skills')
    await page.assertVisible(panel.getByText('Skills to cover', { exact: true }))

    await panel.getByLabel('Search skills').fill('Front')
    await panel.getByRole('button', { name: 'Add Front float' }).click()
    await page.assertVisible(panel.getByText('0 of 1 covered', { exact: true }))
    await panel.getByLabel('Search skills').fill('Bubbles')
    await panel.getByRole('button', { name: 'Add Bubbles', exact: true }).click()
    await page.assertVisible(panel.getByText('0 of 2 covered', { exact: true }))

    const links = await CurriculumStageSkill.query()
      .where('curriculumStageId', stage.id)
      .orderBy('position')
      .preload('skillBankSkill')
    assert.deepEqual(
      links.map((link) => [link.position, link.skillBankSkill.name]),
      [
        [1, 'Front float'],
        [2, 'Bubbles'],
      ]
    )
    await page.assertVisible(
      panel.locator('[data-testid="stage-skill"][data-covered="false"]', { hasText: 'Front float' })
    )

    // Class 1.1 covers Front float: its chip is ticked.
    await page.goto(route('curriculum_placements.show', { id: placement.id }))
    await page.getByLabel('Search skills').fill('Front')
    await page.getByRole('button', { name: 'Add Front float' }).click()
    await page.assertVisible(page.getByTestId('covered-skills').getByText('Front float'))

    // The class's "+ Add skill" offers the stage's other skill first.
    await page.getByLabel('Search skills').click()
    const fromStage = page.getByTestId('stage-skill-options')
    await page.assertVisible(fromStage.getByText('From this stage', { exact: true }))
    await page.assertTextContains(fromStage.getByRole('button').first(), 'Bubbles')

    await page.goto(route('curriculum_stages.show', { id: stage.id }))
    await page.assertVisible(panel.getByText('1 of 2 covered', { exact: true }))
    await page.assertVisible(
      panel.locator('[data-testid="stage-skill"][data-covered="true"]', { hasText: 'Front float' })
    )
    await page.assertVisible(
      panel.locator('[data-testid="stage-skill"][data-covered="false"]', { hasText: 'Bubbles' })
    )

    // Removing a stage skill leaves the class's skills alone.
    await panel.getByRole('button', { name: 'Remove Bubbles' }).click()
    await page.assertVisible(panel.getByText('1 of 1 covered', { exact: true }))
    assert.lengthOf(await CurriculumStageSkill.query().where('curriculumStageId', stage.id), 1)
  })

  test("another organisation's stage and skill are refused", async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { school: otherSchool } = await administrator()
    const { stage } = await stageWithClass(school.organisationId)
    const { stage: foreignStage } = await stageWithClass(otherSchool.organisationId)
    const own = await bankSkill(school.organisationId, 'Bubbles')
    const foreignSkill = await bankSkill(otherSchool.organisationId, 'Foreign skill')
    await CurriculumStageSkill.create({
      curriculumStageId: foreignStage.id,
      skillBankSkillId: foreignSkill.id,
      position: 1,
    })
    await browserContext.loginAs(user)
    const page = await visit(route('curriculum_stages.show', { id: stage.id }))

    const foreignStore = urlFor('curriculum_stage_skills.store', { stageId: foreignStage.id })
    assert.equal(
      await sendPageRequest(page, 'POST', foreignStore, { skillBankSkillId: own.id }),
      404
    )
    const foreignDestroy = urlFor('curriculum_stage_skills.destroy', {
      stageId: foreignStage.id,
      id: foreignSkill.id,
    })
    assert.equal(await sendPageRequest(page, 'DELETE', foreignDestroy), 404)
    assert.lengthOf(
      await CurriculumStageSkill.query().where('curriculumStageId', foreignStage.id),
      1
    )

    const ownStore = urlFor('curriculum_stage_skills.store', { stageId: stage.id })
    assert.equal(
      await sendPageRequest(page, 'POST', ownStore, { skillBankSkillId: foreignSkill.id }),
      404
    )
    assert.lengthOf(await CurriculumStageSkill.query().where('curriculumStageId', stage.id), 0)
  })
})
