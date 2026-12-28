import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassSkill from '#models/curriculum_class_skill'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumStageSkill from '#models/curriculum_stage_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import SkillBankService from '#services/skill_bank_service'
import { seedRoles, joinSchool } from '#tests/helpers'
import { RoleName } from '#values/role'

async function administrator() {
  const user = await UserFactory.apply('completed').create()
  const school = await SchoolFactory.merge({ createdByUserId: user.id }).create()
  await joinSchool(user, school, RoleName.ADMINISTRATOR)
  return { user, school }
}

/** A curriculum whose one class and stage both use the global "Front float". */
async function curriculumUsingFrontFloat(organisationId: number) {
  await new SkillBankService().ensureDefaults()
  const frontFloat = await SkillBankSkill.query()
    .whereNull('organisationId')
    .where('name', 'Front float')
    .firstOrFail()
  const curriculum = await Curriculum.create({ organisationId, name: 'Learn to Swim' })
  const stage = await CurriculumStage.create({
    curriculumId: curriculum.id,
    name: 'Water entry',
    position: 1,
  })
  const curriculumClass = await CurriculumClass.create({
    organisationId,
    name: 'Floating',
    durationMinutes: 30,
    lessonsCount: 8,
  })
  const placement = await CurriculumStageClass.create({
    curriculumId: curriculum.id,
    curriculumStageId: stage.id,
    curriculumClassId: curriculumClass.id,
    position: 1,
  })
  await CurriculumClassSkill.create({
    curriculumClassId: curriculumClass.id,
    skillBankSkillId: frontFloat.id,
  })
  await CurriculumStageSkill.create({
    curriculumStageId: stage.id,
    skillBankSkillId: frontFloat.id,
    position: 1,
  })
  return { frontFloat, curriculum, stage, curriculumClass, placement }
}

test.group('Curriculum skills follow Skill Bank changes', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('renaming a global skill renames it on classes and stages', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { frontFloat, stage, curriculumClass, placement } = await curriculumUsingFrontFloat(
      school.organisationId
    )
    await browserContext.loginAs(user)

    const page = await visit(route('skill_bank.index'))
    await page.getByRole('button', { name: 'Edit Front float' }).click()
    await page.getByLabel('Skill name').fill('Starfish float')
    await page.getByRole('button', { name: 'Save skill' }).click()
    await page.assertVisible('text=Skill updated.')

    const override = await SkillBankSkill.query()
      .where('organisationId', school.organisationId)
      .where('name', 'Starfish float')
      .firstOrFail()
    const classLinks = await CurriculumClassSkill.query().where(
      'curriculumClassId',
      curriculumClass.id
    )
    assert.deepEqual(
      classLinks.map((link) => link.skillBankSkillId),
      [override.id]
    )
    const stageLinks = await CurriculumStageSkill.query().where('curriculumStageId', stage.id)
    assert.deepEqual(
      stageLinks.map((link) => [link.skillBankSkillId, link.position]),
      [[override.id, 1]]
    )
    assert.notEqual(override.id, frontFloat.id)

    await page.goto(route('curriculum_placements.show', { id: placement.id }))
    const covered = page.getByTestId('covered-skills')
    await page.assertVisible(covered.getByText('Starfish float'))
    await page.assertNotExists(covered.getByText('Front float'))

    await page.goto(route('curriculum_stages.show', { id: stage.id }))
    const stageSkills = page.getByTestId('stage-skills')
    await page.assertVisible(
      stageSkills.locator('[data-testid="stage-skill"]', { hasText: 'Starfish float' })
    )
    await page.assertNotExists(
      stageSkills.locator('[data-testid="stage-skill"]', { hasText: 'Front float' })
    )
  })

  test('removing a skill takes it off classes and stages', async ({
    assert,
    visit,
    route,
    browserContext,
  }) => {
    const { user, school } = await administrator()
    const { curriculum, stage, curriculumClass, placement } = await curriculumUsingFrontFloat(
      school.organisationId
    )
    await browserContext.loginAs(user)

    const page = await visit(route('skill_bank.index'))
    await page.getByRole('button', { name: 'Remove Front float' }).click()
    await page.assertVisible('text=Skill removed from the organisation bank.')

    assert.lengthOf(
      await CurriculumClassSkill.query().where('curriculumClassId', curriculumClass.id),
      0
    )
    assert.lengthOf(await CurriculumStageSkill.query().where('curriculumStageId', stage.id), 0)

    await page.goto(route('curriculum_placements.show', { id: placement.id }))
    await page.assertNotExists(page.getByTestId('covered-skills').getByText('Front float'))

    await page.goto(route('curriculum_stages.show', { id: stage.id }))
    await page.assertNotExists(
      page.getByTestId('stage-skills').locator('[data-testid="stage-skill"]')
    )

    await page.goto(route('curricula.show', { id: curriculum.id }))
    await page.assertVisible(
      page.getByTestId('warnings').getByText('1.1 Floating has no skills yet')
    )
    await page.assertDisabled(page.getByRole('button', { name: 'Publish' }))
  })
})
