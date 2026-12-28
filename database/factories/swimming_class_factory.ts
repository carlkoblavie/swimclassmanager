import factory from '@adonisjs/lucid/factories'
import { DateTime } from 'luxon'
import SwimmingClass from '#models/swimming_class'
import LevelStage from '#models/level_stage'
import CurriculumClass from '#models/curriculum_class'
import School from '#models/school'
import { LevelFactory } from './level_factory.js'
import { SchoolFactory } from './school_factory.js'

export const SwimmingClassFactory = factory
  .define(SwimmingClass, async ({ faker, $trx }) => {
    const school = $trx ? await SchoolFactory.client($trx).create() : await SchoolFactory.create()
    const level = $trx
      ? await LevelFactory.client($trx).merge({ capacity: 12 }).create()
      : await LevelFactory.merge({ capacity: 12 }).create()
    const stage = await LevelStage.create(
      {
        levelId: level.id,
        code: `L00ST${faker.string.numeric(6)}`,
        name: 'Foundations',
        position: 1,
        classesCount: 10,
        description: null,
      },
      $trx ? { client: $trx } : undefined
    )

    return {
      schoolId: school.id,
      levelId: level.id,
      levelStageId: stage.id,
      code: `ST00CL${faker.string.numeric(6)}`,
      name: `${faker.word.adjective()} Swim Class ${faker.string.alphanumeric(4)}`,
      aim: 'Build confidence in the water.',
      assessmentGoals: JSON.stringify(['Float unaided for 10 seconds.']),
      weekday: 1,
      startTime: '09:00',
      durationMinutes: 45,
      location: null,
    }
  })
  // Every class runs a curriculum class: give it its own in the school's organisation unless one was merged in.
  .before('create', async (_factory, swimmingClass, { $trx }) => {
    if (swimmingClass.curriculumClassId) {
      return
    }
    const school = await School.findOrFail(swimmingClass.schoolId, { client: $trx })
    let name = swimmingClass.name
    let suffix = 1
    while (await CurriculumClass.nameTaken(school.organisationId, name, { trx: $trx })) {
      suffix += 1
      name = `${swimmingClass.name} (${suffix})`
    }
    const curriculumClass = await CurriculumClass.create(
      {
        organisationId: school.organisationId,
        name,
        durationMinutes: swimmingClass.durationMinutes,
        lessonsCount: swimmingClass.maxLessons,
        mainObjective: swimmingClass.aim,
      },
      { client: $trx }
    )
    swimmingClass.curriculumClassId = curriculumClass.id
  })
  .state('cancelled', (swimmingClass) => {
    swimmingClass.cancelledAt = DateTime.now()
  })
  .build()
