import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { ProgramFactory } from '#database/factories/program_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import Program from '#models/program'
import ProgramAuthoringService from '#services/program_authoring_service'
import { storeProgramValidator } from '#validators/program'

const payload = (name: string) => ({
  name,
  description: 'x',
  levels: [
    {
      name: 'Beginner',
      ageGroup: '4-7',
      description: 'x',
      defaultFee: 50,
      classesCount: 8,
      audience: 'child' as const,
    },
  ],
})

test.group('Program organisation', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('program names are unique per organisation, not app-wide', async ({ assert }) => {
    const a = await OrganisationFactory.create()
    const b = await OrganisationFactory.create()
    const service = new ProgramAuthoringService()

    const inA = await service.create(payload('Swim School'), a.name, a.id)
    const inB = await service.create(payload('Swim School'), b.name, b.id)
    assert.equal(inA.organisationId, a.id)
    assert.equal(inB.organisationId, b.id)

    const error = await storeProgramValidator
      .validate(payload('swim school'), { meta: { organisationId: a.id } })
      .catch((e) => e)
    assert.equal(error.messages[0].message, 'A program with this name already exists')
    await storeProgramValidator.validate(payload('Another'), { meta: { organisationId: a.id } })
  })

  test("the forOrganisation scope returns only that organisation's programs", async ({
    assert,
  }) => {
    const a = await OrganisationFactory.create()
    const b = await OrganisationFactory.create()
    const inA = await ProgramFactory.merge({ organisationId: a.id }).create()
    await ProgramFactory.merge({ organisationId: b.id }).create()

    const found = await Program.query().withScopes((s) => s.forOrganisation(a.id))
    assert.deepEqual(
      found.map((program) => program.id),
      [inA.id]
    )
  })

  test('a program cannot be saved without an organisation', async ({ assert }) => {
    await assert.rejects(
      () => Program.create({ name: 'Orphan', code: 'ZZP000009', description: 'x' }),
      'A program must belong to an organisation'
    )
  })

  test('a refused curriculum link rolls back the whole program create', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const curriculum = await Curriculum.create({
      organisationId: organisation.id,
      name: 'Draft Plan',
      status: 'draft',
    })
    await CurriculumStage.create({ curriculumId: curriculum.id, name: 'Starter', position: 1 })
    const data = payload('Linked')
    data.levels[0] = { ...data.levels[0], curriculumId: curriculum.id, stageCount: 1 } as never

    await assert.rejects(
      () => new ProgramAuthoringService().create(data, organisation.name, organisation.id),
      'Publish this curriculum before a Level can use it.'
    )
    assert.lengthOf(await Program.query(), 0)
  })
})
