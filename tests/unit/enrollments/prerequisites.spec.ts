import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import Enrollment from '#models/enrollment'
import Signup from '#models/signup'
import SwimYear from '#models/swim_year'
import type Learner from '#models/learner'
import type School from '#models/school'
import LearnerEnrolmentService from '#services/learner_enrolment_service'
import { seedLinkedLevel, seedRoles } from '#tests/helpers'
import { EnrollmentStatus } from '#values/enrollment_status'

async function makeLearner(school: School): Promise<Learner> {
  const signup = await Signup.create({
    schoolId: school.id,
    contactName: 'Parent',
    contactEmail: 'parent@example.com',
    contactPhone: '0555000111',
    whatsapp: null,
    message: null,
  })
  return signup.related('learners').create({
    firstName: 'Kid',
    lastName: 'One',
    dateOfBirth: DateTime.fromISO('2018-01-01'),
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  })
}

async function swimYearWithTerm(school: School, year: number) {
  const swimYear = await SwimYear.create({
    schoolId: school.id,
    name: String(year),
    startsOn: DateTime.fromISO(`${year}-01-01`),
    endsOn: DateTime.fromISO(`${year}-12-31`),
  })
  const term = await swimYear.related('terms').create({
    name: 'Term 1',
    position: 1,
    startsOn: DateTime.fromISO(`${year}-01-01`),
    endsOn: DateTime.fromISO(`${year}-12-31`),
  })
  return { swimYear, term }
}

/**
 * Curriculum class B ("Body Position WTS002") requires A ("Water Confidence WTS001"). A learner
 * awaits placement (active, no class) in this year's instance of B.
 */
async function context() {
  const school = await SchoolFactory.create()
  const linked = await seedLinkedLevel(school)
  const [classA, classB] = linked.curriculumClasses[0]
  await classB.related('prerequisites').attach([classA.id])

  const { swimYear, term } = await swimYearWithTerm(school, 2026)
  const instanceOfB = await SwimmingClassFactory.merge({
    schoolId: school.id,
    termId: term.id,
    levelId: linked.level.id,
    levelStageId: linked.levelStages[0].id,
    curriculumClassId: classB.id,
    name: classB.name,
  }).create()

  const learner = await makeLearner(school)
  await Enrollment.create({
    schoolId: school.id,
    learnerId: learner.id,
    levelId: linked.level.id,
    swimYearId: swimYear.id,
    termId: term.id,
    status: EnrollmentStatus.ACTIVE,
    price: 0,
    currency: 'GHS',
  })

  return { school, classA, classB, instanceOfB, learner }
}

/** An active enrolment, last year, in an instance of `curriculumClassId` in another Level. */
async function enrolInPastInstance(
  school: School,
  learner: Learner,
  curriculumClassId: number,
  enrolmentSchool: School = school,
  cancelled = false
) {
  const other = await seedLinkedLevel(school)
  const { swimYear, term } = await swimYearWithTerm(enrolmentSchool, 2025)
  const instance = await SwimmingClassFactory.merge({
    schoolId: enrolmentSchool.id,
    termId: term.id,
    levelId: other.level.id,
    levelStageId: other.levelStages[0].id,
    curriculumClassId,
    name: 'Past instance',
    cancelledAt: cancelled ? DateTime.now() : null,
  }).create()
  await Enrollment.create({
    schoolId: enrolmentSchool.id,
    learnerId: learner.id,
    levelId: other.level.id,
    swimYearId: swimYear.id,
    termId: term.id,
    swimmingClassId: instance.id,
    status: EnrollmentStatus.ACTIVE,
    price: 0,
    currency: 'GHS',
  })
}

async function messageOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

test.group('Placing learners: curriculum class prerequisites', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('a learner without an active enrolment in a prerequisite class is refused', async ({
    assert,
  }) => {
    const { school, instanceOfB, learner } = await context()

    const message = await messageOf(
      new LearnerEnrolmentService().placeLearners(school, {
        learnerIds: [learner.id],
        swimmingClassId: instanceOfB.id,
        startDate: DateTime.fromISO('2026-02-01'),
      })
    )

    assert.equal(message, 'Learners must clear Water Confidence WTS001 before joining this class.')
    const enrollment = await Enrollment.query().where('termId', instanceOfB.termId!).firstOrFail()
    assert.isNull(enrollment.swimmingClassId)
  })

  test('a learner actively enrolled in an instance of the prerequisite class is placed', async ({
    assert,
  }) => {
    const { school, classA, instanceOfB, learner } = await context()
    await enrolInPastInstance(school, learner, classA.id)

    const placed = await new LearnerEnrolmentService().placeLearners(school, {
      learnerIds: [learner.id],
      swimmingClassId: instanceOfB.id,
      startDate: DateTime.fromISO('2026-02-01'),
    })

    assert.equal(placed, 1)
    const enrollment = await Enrollment.query().where('termId', instanceOfB.termId!).firstOrFail()
    assert.equal(enrollment.swimmingClassId, instanceOfB.id)
  })

  test('an enrolment in A at another school does not count', async ({ assert }) => {
    const { school, classA, instanceOfB, learner } = await context()
    const otherSchool = await SchoolFactory.merge({
      organisationId: school.organisationId,
    }).create()
    await enrolInPastInstance(school, learner, classA.id, otherSchool)

    const message = await messageOf(
      new LearnerEnrolmentService().placeLearners(school, {
        learnerIds: [learner.id],
        swimmingClassId: instanceOfB.id,
        startDate: DateTime.fromISO('2026-02-01'),
      })
    )

    assert.equal(message, 'Learners must clear Water Confidence WTS001 before joining this class.')
  })

  test('the enrolment being moved does not clear the prerequisite for its own move', async ({
    assert,
  }) => {
    const { school, classA, instanceOfB, learner } = await context()
    const instanceOfA = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: instanceOfB.termId,
      levelId: instanceOfB.levelId,
      levelStageId: instanceOfB.levelStageId,
      curriculumClassId: classA.id,
      name: classA.name,
    }).create()
    const service = new LearnerEnrolmentService()

    // Placed in A this term, then the same enrolment row is moved into B.
    await service.placeLearners(school, {
      learnerIds: [learner.id],
      swimmingClassId: instanceOfA.id,
      startDate: DateTime.fromISO('2026-02-01'),
    })
    const message = await messageOf(
      service.placeLearners(school, {
        learnerIds: [learner.id],
        swimmingClassId: instanceOfB.id,
        startDate: DateTime.fromISO('2026-02-01'),
      })
    )

    assert.equal(message, 'Learners must clear Water Confidence WTS001 before joining this class.')
    const enrollment = await Enrollment.query().where('termId', instanceOfB.termId!).firstOrFail()
    assert.equal(enrollment.swimmingClassId, instanceOfA.id)
  })

  test('an enrolment in a cancelled instance of A does not count', async ({ assert }) => {
    const { school, classA, instanceOfB, learner } = await context()
    await enrolInPastInstance(school, learner, classA.id, school, true)

    const message = await messageOf(
      new LearnerEnrolmentService().placeLearners(school, {
        learnerIds: [learner.id],
        swimmingClassId: instanceOfB.id,
        startDate: DateTime.fromISO('2026-02-01'),
      })
    )

    assert.equal(message, 'Learners must clear Water Confidence WTS001 before joining this class.')
  })
})
