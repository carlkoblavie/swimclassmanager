import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import Level from '#models/level'
import LevelStage from '#models/level_stage'
import { DateTime } from 'luxon'
import { SchoolFactory } from '#database/factories/school_factory'
import Enrollment from '#models/enrollment'
import EnrollmentStage from '#models/enrollment_stage'
import Signup from '#models/signup'
import SwimYear from '#models/swim_year'
import LevelCurriculumService from '#services/level_curriculum_service'

async function makeCurriculum(
  organisationId: number,
  names: string[],
  status: 'draft' | 'published' = 'published',
  name = 'Watersmart'
) {
  const curriculum = await Curriculum.create({ organisationId, name, status })
  for (const [index, stageName] of names.entries()) {
    await CurriculumStage.create({
      curriculumId: curriculum.id,
      name: stageName,
      position: index + 1,
    })
  }
  return curriculum
}

async function levelIn(organisationId: number) {
  const level = await LevelFactory.create()
  await level.load('program')
  level.program.organisationId = organisationId
  await level.program.save()
  return level
}

async function termIn(schoolId: number, year: string, termName = 'Term 1') {
  const swimYear =
    (await SwimYear.query().where('schoolId', schoolId).where('name', year).first()) ??
    (await SwimYear.create({
      schoolId,
      name: year,
      startsOn: DateTime.fromISO(`${year}-01-01`),
      endsOn: DateTime.fromISO(`${year}-12-31`),
    }))
  const term = await swimYear.related('terms').create({
    name: termName,
    position: termName === 'Term 1' ? 1 : 2,
    startsOn: DateTime.fromISO(`${year}-01-01`),
    endsOn: DateTime.fromISO(`${year}-12-31`),
  })
  return { swimYear, term }
}

async function messageOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e) => e
  )
  return error?.message as string | undefined
}

test.group('LevelCurriculumService', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  const service = new LevelCurriculumService()

  test('links a published curriculum of the programs organisation', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B', 'C', 'D'])
    const level = await levelIn(org.id)

    await service.link(level, curriculum.id, 2)

    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.curriculumId, curriculum.id)
    assert.equal(fresh.stageCount, 2)
  })

  test('refuses a draft curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B'], 'draft')
    const level = await levelIn(org.id)

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      'Publish this curriculum before a Level can use it.'
    )
  })

  test("refuses another organisation's curriculum", async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const other = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(other.id, ['A', 'B'])
    const level = await levelIn(org.id)

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      'Choose a curriculum from this organisation.'
    )
  })

  test('refuses a stage count of 0 or more than the curriculum has', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B', 'C', 'D'])
    const level = await levelIn(org.id)

    for (const count of [0, 5, null]) {
      assert.equal(
        await messageOf(service.link(level, curriculum.id, count)),
        'Choose between 1 and 4 stages.'
      )
    }
  })

  test('linking a level with no stages creates curriculum stages 1..N', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer', 'Navigator', 'Voyager'])
    const level = await levelIn(org.id)

    await service.link(level, curriculum.id, 2)

    const stages = await LevelStage.query().where('levelId', level.id).orderBy('position')
    assert.deepEqual(
      stages.map((s) => [s.position, s.name]),
      [
        [1, 'Starter'],
        [2, 'Explorer'],
      ]
    )
    assert.isTrue(stages.every((s) => /\S/.test(s.code)))
  })

  test('relinking renames stages in place and keeps their ids', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const elementary = await makeCurriculum(org.id, ['Alpha', 'Beta'], 'published', 'Elementary')
    const water = await makeCurriculum(org.id, ['Starter', 'Explorer', 'Navigator'])
    const level = await levelIn(org.id)
    await service.link(level, elementary.id, 2)
    const before = await LevelStage.query().where('levelId', level.id).orderBy('position')

    await service.link(level, water.id, 2)

    const after = await LevelStage.query().where('levelId', level.id).orderBy('position')
    assert.deepEqual(
      after.map((s) => s.id),
      before.map((s) => s.id)
    )
    assert.deepEqual(
      after.map((s) => s.name),
      ['Starter', 'Explorer']
    )
  })

  test('a smaller count removes the extra stages and a larger one adds them', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer', 'Navigator', 'Voyager'])
    const level = await levelIn(org.id)
    const names = async () =>
      (await LevelStage.query().where('levelId', level.id).orderBy('position')).map((s) => s.name)

    await service.link(level, curriculum.id, 3)
    assert.deepEqual(await names(), ['Starter', 'Explorer', 'Navigator'])
    await service.link(level, curriculum.id, 1)
    assert.deepEqual(await names(), ['Starter'])
    await service.link(level, curriculum.id, 4)
    assert.deepEqual(await names(), ['Starter', 'Explorer', 'Navigator', 'Voyager'])
  })

  test('refuses to remove a stage that a scheduled class uses and changes nothing', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)
    const stage2 = await LevelStage.query()
      .where('levelId', level.id)
      .where('position', 2)
      .firstOrFail()
    const school = await SchoolFactory.merge({ organisationId: org.id }).create()
    const { term } = await termIn(school.id, '2026')
    await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: level.id,
      levelStageId: stage2.id,
      name: 'Tue 4pm',
    }).create()

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      `Stage 2 (Explorer) has scheduled classes in ${level.name} (Term 1 2026), so it can't be removed.`
    )

    assert.equal((await LevelStage.query().where('levelId', level.id)).length, 2)
    assert.equal((await Level.findOrFail(level.id)).stageCount, 2)
  })

  test('refuses to remove a stage that learners are assigned to and changes nothing', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)
    const stage2 = await LevelStage.query()
      .where('levelId', level.id)
      .where('position', 2)
      .firstOrFail()
    const school = await SchoolFactory.merge({ organisationId: org.id }).create()
    const signup = await Signup.create({
      schoolId: school.id,
      contactName: 'Parent',
      contactEmail: 'parent@example.com',
      contactPhone: '0555000111',
      whatsapp: null,
      message: null,
    })
    const learner = await signup.related('learners').create({
      firstName: 'Kid',
      lastName: 'One',
      dateOfBirth: DateTime.fromISO('2018-01-01'),
      gender: 'Male',
      nationality: 'Ghanaian',
      residentialLocation: 'Accra',
      medicalInfo: 'None',
    })
    const swimYear = await SwimYear.create({
      schoolId: school.id,
      name: '2026',
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-12-31'),
    })
    const enrollment = await Enrollment.create({
      schoolId: school.id,
      learnerId: learner.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      status: 'pending',
      price: 0,
      currency: 'GHS',
    })
    await EnrollmentStage.updateOrCreate(
      { enrollmentId: enrollment.id, levelStageId: stage2.id },
      { status: 'upcoming', position: 2 }
    )

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      'Stage 2 (Explorer) has learners assigned. Move them to another stage first.'
    )

    assert.equal((await LevelStage.query().where('levelId', level.id)).length, 2)
    assert.equal((await Level.findOrFail(level.id)).stageCount, 2)
  })

  test('refuses to remove a stage that a class uses as its prerequisite', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)
    const stages = await LevelStage.query().where('levelId', level.id).orderBy('position')
    const other = await levelIn(org.id)
    await other.merge({ name: 'Other Level' }).save()
    await SwimmingClassFactory.merge({
      levelId: other.id,
      levelStageId: stages[0].id,
      prerequisiteStageId: stages[1].id,
      name: 'Wed 5pm',
    }).create()

    assert.equal(
      await messageOf(service.link(level, curriculum.id, 1)),
      "Stage 2 (Explorer) has scheduled classes in Other Level (no term), so it can't be removed."
    )
    assert.equal((await LevelStage.query().where('levelId', level.id)).length, 2)
  })

  test("refuses changing a linked Level's curriculum while it has classes", async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const other = await makeCurriculum(org.id, ['Alpha', 'Beta'], 'published', 'Elementary')
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)
    const stages = await LevelStage.query().where('levelId', level.id).orderBy('position')
    const school = await SchoolFactory.merge({ organisationId: org.id }).create()
    const { term } = await termIn(school.id, '2026')
    const { term: termTwo } = await termIn(school.id, '2026', 'Term 2')
    await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: level.id,
      levelStageId: stages[0].id,
      name: 'Mon 4pm',
    }).create()
    // A cancelled class still runs a class of this curriculum.
    await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: termTwo.id,
      levelId: level.id,
      levelStageId: stages[0].id,
      name: 'Tue 4pm',
      cancelledAt: DateTime.now(),
    }).create()
    const refusal =
      "This level has scheduled classes in Term 1 2026 and Term 2 2026 — its curriculum can't be changed."

    assert.equal(await messageOf(service.link(level, other.id, 2)), refusal)
    assert.equal(await messageOf(service.link(level, null, null)), refusal)

    const fresh = await Level.findOrFail(level.id)
    assert.equal(fresh.curriculumId, curriculum.id)
    assert.deepEqual(
      (await LevelStage.query().where('levelId', level.id).orderBy('position')).map((s) => s.name),
      ['Starter', 'Explorer']
    )
  })

  test('a Level with classes can still cover more stages of its curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer', 'Navigator'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)
    const stages = await LevelStage.query().where('levelId', level.id).orderBy('position')
    await SwimmingClassFactory.merge({ levelId: level.id, levelStageId: stages[0].id }).create()

    await service.link(level, curriculum.id, 3)

    assert.equal((await Level.findOrFail(level.id)).stageCount, 3)
  })

  test('works inside a callers transaction and rolls back with it', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const level = await levelIn(org.id)

    const trx = await db.transaction()
    await service.link(level, curriculum.id, 2, trx)
    await trx.rollback()

    assert.equal((await LevelStage.query().where('levelId', level.id)).length, 0)
    assert.isNull((await Level.findOrFail(level.id)).curriculumId)
  })

  test('unlinking keeps the stages', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)

    await service.link(level, null, null)

    assert.equal((await LevelStage.query().where('levelId', level.id)).length, 2)
  })

  test('renaming a curriculum stage renames linked level stages', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Explorer'])
    const two = await levelIn(org.id)
    const one = await levelIn(org.id)
    const unlinked = await levelIn(org.id)
    await service.link(two, curriculum.id, 2)
    await service.link(one, curriculum.id, 1)
    await LevelStage.create({ levelId: unlinked.id, code: 'U1', name: 'Starter', position: 1 })

    const stage1 = await CurriculumStage.query()
      .where('curriculumId', curriculum.id)
      .where('position', 1)
      .firstOrFail()
    stage1.name = 'Splash'
    await stage1.save()
    await service.syncStageName(stage1.id)

    const nameAt = async (level: Level) =>
      (await LevelStage.query().where('levelId', level.id).where('position', 1).firstOrFail()).name
    assert.equal(await nameAt(two), 'Splash')
    assert.equal(await nameAt(one), 'Splash')
    assert.equal(await nameAt(unlinked), 'Starter')
  })

  test('stagesMismatch is null with no stages or matching names, else the message', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['Starter', 'Swimmer', 'Racer'])
    await curriculum.load('stages')
    const level = await levelIn(org.id)
    await level.load('stages')
    assert.isNull(service.stagesMismatch(level, curriculum, 2))

    await LevelStage.create({ levelId: level.id, code: 'S1', name: ' starter ', position: 1 })
    await LevelStage.create({ levelId: level.id, code: 'S2', name: 'Improver', position: 2 })
    await level.load('stages')
    assert.equal(
      service.stagesMismatch(level, curriculum, 2),
      "This Level's stages ( starter , Improver) don't match Watersmart stages 1–2 (Starter, Swimmer)."
    )
    level.stages[1].name = 'SWIMMER'
    assert.isNull(service.stagesMismatch(level, curriculum, 2))
  })

  test('unlinks with a null curriculum', async ({ assert }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B'])
    const level = await levelIn(org.id)
    await service.link(level, curriculum.id, 2)

    await service.link(level, null, null)

    const fresh = await Level.findOrFail(level.id)
    assert.isNull(fresh.curriculumId)
    assert.isNull(fresh.stageCount)
  })

  test('levelsUsing and coveredStageCount report the levels that use a curriculum', async ({
    assert,
  }) => {
    const org = await OrganisationFactory.create()
    const curriculum = await makeCurriculum(org.id, ['A', 'B', 'C', 'D'])
    const full = await levelIn(org.id)
    const half = await levelIn(org.id)
    await levelIn(org.id)
    await service.link(full, curriculum.id, 4)
    await service.link(half, curriculum.id, 2)

    const levels = await service.levelsUsing(curriculum.id)
    assert.sameMembers(
      levels.map((level) => level.id),
      [full.id, half.id]
    )
    assert.isTrue(levels.every((level) => level.program !== undefined))
    assert.equal(await service.coveredStageCount(curriculum.id), 4)

    const unused = await makeCurriculum(org.id, ['A'], 'published', 'Unused')
    assert.equal(await service.coveredStageCount(unused.id), 0)
  })
})
