import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import SwimmingClass from '#models/swimming_class'
import type School from '#models/school'
import { linkClassesToCurriculum, ORPHAN_CLASS_NAME } from '#services/class_curriculum_linker'
import { seedLinkedLevel, seedSwimYear } from '#tests/helpers'

async function setup() {
  const school = await SchoolFactory.create()
  const { term } = await seedSwimYear(school)
  const linked = await seedLinkedLevel(school)
  return { school, term, ...linked }
}

type Setup = Awaited<ReturnType<typeof setup>>

/**
 * A legacy class in the linked Level. The factory gives it a placeholder
 * curriculum class of its own (the column is NOT NULL), which the linker
 * replaces. Its content matches the same-named curriculum class by default.
 */
async function legacyClass(
  { school, term, level, levelStages }: Setup,
  name: string,
  overrides: Partial<{ aim: string | null; cancelledAt: DateTime; stage: number }> = {}
) {
  return SwimmingClassFactory.merge({
    schoolId: (school as School).id,
    levelId: level.id,
    levelStageId: levelStages[(overrides.stage ?? 1) - 1].id,
    termId: term.id,
    name,
    aim: overrides.aim === undefined ? `${name.replace(/\s+/g, ' ')} objective` : overrides.aim,
    assessmentGoals: null,
    ...(overrides.cancelledAt ? { cancelledAt: overrides.cancelledAt } : {}),
  }).create()
}

function link() {
  return db.transaction((trx) => linkClassesToCurriculum(trx))
}

async function curriculumClassOf(swimmingClass: SwimmingClass) {
  const fresh = await SwimmingClass.findOrFail(swimmingClass.id)
  return fresh.curriculumClassId
}

test.group('linkClassesToCurriculum', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("links each class to the same-named curriculum class in its Level's curriculum", async ({
    assert,
  }) => {
    const seeded = await setup()
    const [[waterConfidence], [improver]] = seeded.curriculumClasses
    const first = await legacyClass(seeded, 'water confidence  wts001', {
      aim: 'Water Confidence WTS001 objective',
    })
    const second = await legacyClass(seeded, 'Improver WTI000', { stage: 2 })

    const report = await link()

    assert.equal(report.linked, 2)
    assert.deepEqual(report.deleted, [])
    assert.deepEqual(report.differences, [])
    assert.equal(await curriculumClassOf(first), waterConfidence.id)
    assert.equal(await curriculumClassOf(second), improver.id)
  })

  test('links a cancelled class like the rest', async ({ assert }) => {
    const seeded = await setup()
    const [[waterConfidence]] = seeded.curriculumClasses
    await legacyClass(seeded, 'Water Confidence WTS001')
    const cancelled = await legacyClass(seeded, 'Water Confidence WTS001', {
      cancelledAt: DateTime.now(),
    })

    const report = await link()

    assert.equal(report.linked, 2)
    assert.equal(await curriculumClassOf(cancelled), waterConfidence.id)
  })

  test(`deletes "${ORPHAN_CLASS_NAME}" only when it has no lessons and no enrolments`, async ({
    assert,
  }) => {
    const seeded = await setup()
    const orphan = await legacyClass(seeded, ORPHAN_CLASS_NAME)
    await legacyClass(seeded, 'Water Confidence WTS001')

    const report = await link()

    assert.deepEqual(report.deleted, [ORPHAN_CLASS_NAME])
    assert.equal(report.linked, 1)
    assert.isNull(await SwimmingClass.find(orphan.id))
  })

  test(`refuses to delete "${ORPHAN_CLASS_NAME}" when it has a lesson`, async ({ assert }) => {
    const seeded = await setup()
    const orphan = await legacyClass(seeded, ORPHAN_CLASS_NAME)
    await db.table('class_lessons').insert({
      swimming_class_id: orphan.id,
      date: '2026-09-11',
      created_at: '2026-09-01 00:00:00',
    })

    await assert.rejects(() => link(), new RegExp(ORPHAN_CLASS_NAME))
    assert.isNotNull(await SwimmingClass.find(orphan.id))
  })

  test('throws naming every unmatched class and writes nothing', async ({ assert }) => {
    const seeded = await setup()
    const matching = await legacyClass(seeded, 'Water Confidence WTS001')
    const placeholder = matching.curriculumClassId
    await legacyClass(seeded, 'Mystery')
    await legacyClass(seeded, 'Another Mystery')

    try {
      await link()
      assert.fail('expected the linker to throw')
    } catch (error) {
      assert.include((error as Error).message, '"Mystery"')
      assert.include((error as Error).message, '"Another Mystery"')
    }
    assert.equal(await curriculumClassOf(matching), placeholder)
  })

  test('throws for a class whose Level has no curriculum', async ({ assert }) => {
    const seeded = await setup()
    await seeded.level.merge({ curriculumId: null, stageCount: null }).save()
    await legacyClass(seeded, 'Water Confidence WTS001')

    await assert.rejects(() => link(), /its Level has no curriculum/)
  })

  test('throws when two non-cancelled classes map to the same (school, term, level, curriculum class)', async ({
    assert,
  }) => {
    const seeded = await setup()
    await legacyClass(seeded, 'Water Confidence WTS001')
    await legacyClass(seeded, 'WATER CONFIDENCE WTS001')

    await assert.rejects(() => link(), /both run curriculum class "Water Confidence WTS001"/)
  })

  test("throws when a class's Level stage is not at its curriculum class's stage position", async ({
    assert,
  }) => {
    const seeded = await setup()
    const matching = await legacyClass(seeded, 'Water Confidence WTS001')
    const placeholder = matching.curriculumClassId
    // Improver WTI000 sits in curriculum stage 2; this class is on Level stage 1.
    await legacyClass(seeded, 'Improver WTI000', { stage: 1 })

    await assert.rejects(
      () => link(),
      /"Improver WTI000" \(class \d+, .+\): its Level stage 1 \(Starter\) is not curriculum stage 2 \(Improver\)/
    )
    assert.equal(await curriculumClassOf(matching), placeholder)
  })

  test('reports differences', async ({ assert }) => {
    const seeded = await setup()
    await legacyClass(seeded, 'Water Confidence WTS001', { aim: 'Something else entirely' })
    await legacyClass(seeded, 'Body Position WTS002')

    const report = await link()

    assert.lengthOf(report.differences, 1)
    assert.include(report.differences[0], 'Water Confidence WTS001')
    assert.include(report.differences[0], 'aim')
  })
})
