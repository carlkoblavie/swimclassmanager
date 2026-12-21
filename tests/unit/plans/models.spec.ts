import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import { OrganisationFactory } from '#database/factories/organisation_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { LevelFactory } from '#database/factories/level_factory'
import SwimYear from '#models/swim_year'
import Signup from '#models/signup'
import Enrollment from '#models/enrollment'
import Plan from '#models/plan'
import EnrollmentPlan from '#models/enrollment_plan'
import { EnrollmentStatus } from '#values/enrollment_status'

test.group('Plan models', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('a plan with a level is readable via level.related(plans)', async ({ assert }) => {
    const organisation = await OrganisationFactory.create()
    const level = await LevelFactory.create()

    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Full',
      description: null,
      lessonsPerCycle: 30,
      defaultFee: 600_000,
      position: 1,
      isActive: true,
      legacyLevelPublicId: null,
    })

    assert.isDefined(plan.publicId)

    const plans = await level.related('plans').query()
    assert.lengthOf(plans, 1)
    assert.equal(plans[0].id, plan.id)
  })

  test('duplicate (enrollment_id, term_id) on enrollment_plans throws', async ({ assert }) => {
    const school = await SchoolFactory.create()
    const organisation = await OrganisationFactory.create()
    const level = await LevelFactory.create()
    const plan = await Plan.create({
      organisationId: organisation.id,
      levelId: level.id,
      name: 'Full',
      description: null,
      lessonsPerCycle: 30,
      defaultFee: 600_000,
      position: 1,
      isActive: true,
      legacyLevelPublicId: null,
    })

    const swimYear = await SwimYear.create({
      schoolId: school.id,
      name: '2026',
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-12-31'),
    })
    const term = await swimYear.related('terms').create({
      name: 'Cycle One',
      position: 1,
      startsOn: DateTime.fromISO('2026-01-01'),
      endsOn: DateTime.fromISO('2026-03-31'),
    })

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

    const enrollment = await Enrollment.create({
      schoolId: school.id,
      levelId: level.id,
      swimYearId: swimYear.id,
      learnerId: learner.id,
      status: EnrollmentStatus.PENDING,
      price: 600_000,
      currency: 'GHS',
    })

    await EnrollmentPlan.create({
      enrollmentId: enrollment.id,
      termId: term.id,
      planId: plan.id,
      price: 600_000,
      currency: 'GHS',
      lessonsAllowed: 30,
      purchaseItemId: null,
    })

    await assert.rejects(() =>
      EnrollmentPlan.create({
        enrollmentId: enrollment.id,
        termId: term.id,
        planId: plan.id,
        price: 600_000,
        currency: 'GHS',
        lessonsAllowed: 30,
        purchaseItemId: null,
      })
    )

    const enrollmentPlans = await enrollment.related('plans').query()
    assert.lengthOf(enrollmentPlans, 1)
  })
})
