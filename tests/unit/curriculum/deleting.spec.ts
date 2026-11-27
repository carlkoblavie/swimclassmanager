import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumClassPrerequisite from '#models/curriculum_class_prerequisite'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import CurriculumOutlineService from '#services/curriculum_outline_service'

test.group('Curriculum class deletion rules', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  async function setup() {
    const organisation = await OrganisationFactory.create()
    const make = (name: string) =>
      CurriculumClass.create({ organisationId: organisation.id, name, durationMinutes: 30 })
    return { organisation, make, outline: new CurriculumOutlineService() }
  }

  test('placed classes are blocked, with the curriculum count', async ({ assert }) => {
    const { organisation, make, outline } = await setup()
    const floating = await make('Floating')
    for (const name of ['A', 'B']) {
      const curriculum = await Curriculum.create({ organisationId: organisation.id, name })
      const stage = await CurriculumStage.create({
        curriculumId: curriculum.id,
        name: 'Stage',
        position: 1,
      })
      await CurriculumStageClass.create({
        curriculumId: curriculum.id,
        curriculumStageId: stage.id,
        curriculumClassId: floating.id,
        position: 1,
      })
    }
    assert.equal(
      await outline.deletionBlock(floating.id),
      'Used in 2 curricula — remove it from every stage first'
    )
  })

  test('a prerequisite is blocked, naming the dependant class', async ({ assert }) => {
    const { make, outline } = await setup()
    const floating = await make('Floating')
    const kicking = await make('Kicking')
    await CurriculumClassPrerequisite.create({
      curriculumClassId: kicking.id,
      prerequisiteClassId: floating.id,
    })
    assert.equal(
      await outline.deletionBlock(floating.id),
      'Required by Kicking — remove it as a prerequisite first'
    )
    assert.isNull(await outline.deletionBlock(kicking.id))
  })
})
