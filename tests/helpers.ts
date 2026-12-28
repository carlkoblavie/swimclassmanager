import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { RoleName } from '#values/role'
import { rolePermissions } from '#start/permissions'
import type School from '#models/school'
import Role from '#models/role'
import Membership from '#models/membership'
import SwimYear from '#models/swim_year'
import type User from '#models/user'
import type { Page } from 'playwright'
import LevelStage from '#models/level_stage'
import LevelStageActivity from '#models/level_stage_activity'
import LevelStageSkill from '#models/level_stage_skill'
import SkillBankSkill from '#models/skill_bank_skill'
import { ProgramFactory } from '#database/factories/program_factory'
import { LevelFactory } from '#database/factories/level_factory'
import { SkillBankFamilyKey } from '#values/skill_bank_family'
import Curriculum from '#models/curriculum'
import CurriculumClass from '#models/curriculum_class'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import LevelCurriculumService from '#services/level_curriculum_service'
import PlanBackfillService from '#services/plan_backfill_service'
import Enrollment from '#models/enrollment'
import Signup from '#models/signup'
import { EnrollmentStatus } from '#values/enrollment_status'

/**
 * Idempotently ensure the default role catalog exists with each role's
 * permissions. Re-run after each `truncate()` in groups whose tests found a
 * school, assert the catalog, or exercise permission-gated routes.
 */
export async function seedRoles() {
  for (const name of Object.values(RoleName)) {
    const permissions = JSON.stringify(rolePermissions[name] ?? [])
    const existing = await db.from('roles').where('name', name).first()
    if (existing) {
      await db.from('roles').where('name', name).update({ permissions })
    } else {
      await db.table('roles').insert({ name, permissions })
    }
  }
}

/**
 * Make a user a member of a school with the named role, and set it as their
 * active school. Requires the role catalog to be seeded.
 */
export async function joinSchool(
  user: User,
  school: School,
  roleName: string
): Promise<Membership> {
  const membership = await Membership.create({ schoolId: school.id, userId: user.id })
  const role = await Role.findByOrFail('name', roleName)
  await membership.related('roles').attach([role.id])

  user.activeOrganisationId = school.organisationId
  user.activeSchoolId = school.id
  await user.save()

  return membership
}

/**
 * Put every plan-less level on sale the way the deploy backfill did: one plan
 * per level (legacy id = the level's public id, the level's fee, and its
 * school settings mirrored). Only levels with an active plan are sellable.
 */
export async function putLevelsOnSale(organisationId?: number) {
  await new PlanBackfillService().seedForDeploy(organisationId)
}

/**
 * Seed a swim year with a single term wide enough to cover the dates the
 * class builder proposes (one month back through eleven months ahead).
 */
export async function seedSwimYear(school: School) {
  const startsOn = DateTime.now().minus({ months: 1 }).startOf('month')
  const endsOn = DateTime.now().plus({ months: 11 }).endOf('month')
  const name =
    startsOn.year === endsOn.year ? String(startsOn.year) : `${startsOn.year}/${endsOn.year}`

  const swimYear = await SwimYear.create({ schoolId: school.id, name, startsOn, endsOn })
  const term = await swimYear.related('terms').create({
    name: 'Term 1',
    position: 1,
    startsOn,
    endsOn,
  })

  return { swimYear, term }
}

/**
 * Seed an active program with one level, one stage, one skill, and one drill —
 * the minimum curriculum a day-based class can be created against.
 */
export async function seedCurriculum(
  names: {
    program?: string
    level?: string
    stage?: string
    skill?: string
    activity?: string
    organisationId?: number
  } = {}
) {
  const program = await ProgramFactory.merge({
    ...(names.organisationId ? { organisationId: names.organisationId } : {}),
    name: names.program ?? 'Aquatic Program',
    code: 'SAGP01',
  }).create()
  const level = await LevelFactory.merge({
    programId: program.id,
    name: names.level ?? 'Aquatic therapy',
    code: 'P01L01',
    capacity: 10,
    classesCount: 10,
    audience: 'child',
  }).create()
  const stage = await LevelStage.create({
    levelId: level.id,
    code: 'L01ST01',
    name: names.stage ?? 'Waist movement',
    position: 1,
    classesCount: 10,
    description: null,
  })
  const skill = await LevelStageSkill.create({
    levelStageId: stage.id,
    name: names.skill ?? 'Hip rotation',
    passCriteria: 'Smooth circles both directions',
    description: null,
  })
  const activity = await LevelStageActivity.create({
    levelStageSkillId: skill.id,
    name: names.activity ?? 'Standing twists',
    description: null,
    applicationNotes: null,
  })

  return { program, level, stage, skill, activity }
}

/**
 * Seed the Program Level the curriculum import tests read: "Aquatic Program ·
 * Aquatic therapy" with a stage of two classes and two skills, then a stage
 * with no class count and one skill.
 */
export async function seedProgramLevel(
  stages: { name: string; classesCount: number | null; skills: string[] }[] = [
    { name: 'Water entry', classesCount: 2, skills: ['Bubbles', 'Front float'] },
    { name: 'Floating', classesCount: null, skills: ['Star float'] },
  ],
  organisationId?: number
) {
  const { program, level, stage: first, skill, activity } = await seedCurriculum({ organisationId })
  // seedCurriculum's own stage, skill and drill are replaced by the stages asked for.
  await activity.delete()
  await skill.delete()
  await first.delete()

  const levelStages: LevelStage[] = []
  for (const [index, entry] of stages.entries()) {
    const stage = await LevelStage.create({
      levelId: level.id,
      code: `L01ST0${index + 1}`,
      name: entry.name,
      position: index + 1,
      classesCount: entry.classesCount,
      description: null,
    })
    for (const name of entry.skills) {
      await LevelStageSkill.create({
        levelStageId: stage.id,
        name,
        passCriteria: `${name} on their own`,
        description: null,
      })
    }
    levelStages.push(stage)
  }

  return { program, level, stages: levelStages }
}

/**
 * Seed a published curriculum in the school's organisation and a Program
 * Level linked to its first `stageCount` stages (default: all), so the
 * Level's stages mirror the curriculum stages. Library classes are reused by
 * name, so a second call in the same organisation shares them (a new
 * curriculum, Program and Level each time). `curriculumClasses[i]` holds the
 * classes of curriculum stage i + 1, in order.
 */
export async function seedLinkedLevel(
  school: School,
  opts: {
    stageNames?: string[]
    classNamesByStage?: string[][]
    stageCount?: number
    classesCount?: number
    /** Each curriculum class's number of lessons; defaults to the Level's lesson count, else 30. */
    lessonsCount?: number
  } = {}
) {
  const organisationId = school.organisationId
  const stageNames = opts.stageNames ?? ['Starter', 'Improver']
  const classNamesByStage = opts.classNamesByStage ?? [
    ['Water Confidence WTS001', 'Body Position WTS002'],
    ['Improver WTI000'],
  ]

  const taken = await Curriculum.query().where('organisationId', organisationId)
  const curriculum = await Curriculum.create({
    organisationId,
    name: taken.length === 0 ? 'Watersmart' : `Watersmart ${taken.length + 1}`,
    status: 'published',
  })

  const curriculumStages: CurriculumStage[] = []
  const curriculumClasses: CurriculumClass[][] = []
  for (const [index, name] of stageNames.entries()) {
    const stage = await CurriculumStage.create({
      curriculumId: curriculum.id,
      name,
      position: index + 1,
    })
    curriculumStages.push(stage)

    const classes: CurriculumClass[] = []
    for (const [position, className] of (classNamesByStage[index] ?? []).entries()) {
      const curriculumClass =
        (await CurriculumClass.findByName(organisationId, className)) ??
        (await CurriculumClass.create({
          organisationId,
          name: className,
          durationMinutes: 30,
          lessonsCount: opts.lessonsCount ?? opts.classesCount ?? 30,
          mainObjective: `${className} objective`,
        }))
      await CurriculumStageClass.create({
        curriculumId: curriculum.id,
        curriculumStageId: stage.id,
        curriculumClassId: curriculumClass.id,
        position: position + 1,
      })
      classes.push(curriculumClass)
    }
    curriculumClasses.push(classes)
  }

  const program = await ProgramFactory.merge({ organisationId }).create()
  const level = await LevelFactory.merge({
    programId: program.id,
    classesCount: opts.classesCount ?? 10,
  }).create()
  await new LevelCurriculumService().link(
    level,
    curriculum.id,
    opts.stageCount ?? stageNames.length
  )
  const levelStages = await LevelStage.query().where('levelId', level.id).orderBy('position')

  return { program, level, curriculum, curriculumStages, curriculumClasses, levelStages }
}

export async function seedBankSkill(
  organisationId: number,
  skill: LevelStageSkill,
  position = 1
): Promise<SkillBankSkill> {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'legacy',
    sourceKey: `level_stage_skill:${skill.id}`,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name: skill.name,
    description: skill.description,
    passCriteria: skill.passCriteria,
    position,
    isActive: true,
    createdByUserId: null,
  })
}

/**
 * Send a raw JSON request from inside an authenticated page, carrying the
 * XSRF cookie the app set, the way Inertia does. For requests the UI never
 * offers, such as another organisation's ids. Returns the final status.
 */
export async function sendPageRequest(
  page: Page,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body: Record<string, unknown> = {}
): Promise<number> {
  return page.evaluate(
    async (request) => {
      // Runs in the browser; the server tsconfig has no DOM lib.
      const { document } = globalThis as unknown as { document: { cookie: string } }
      const xsrf = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
        ?.slice('XSRF-TOKEN='.length)
      const response = await fetch(request.url, {
        method: request.method,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/html',
          'X-XSRF-TOKEN': decodeURIComponent(xsrf ?? ''),
        },
        body: request.method === 'DELETE' ? undefined : JSON.stringify(request.body),
      })
      return response.status
    },
    { method, url, body }
  )
}

/**
 * Sign up a child and enrol them on a Level for a swim year (active, no purchase), optionally
 * placed on a class and holding a plan for one cycle.
 */
export async function seedEnrolledChild(opts: {
  school: School
  levelId: number
  swimYearId: number
  firstName?: string
  termId?: number | null
  swimmingClassId?: number | null
}) {
  const signup = await Signup.create({
    schoolId: opts.school.id,
    contactName: 'Parent',
    contactEmail: `parent-${Math.random()}@example.com`,
    contactPhone: '0555000111',
    whatsapp: null,
    message: null,
  })
  const learner = await signup.related('learners').create({
    firstName: opts.firstName ?? 'Kofi',
    lastName: 'Mensah',
    dateOfBirth: DateTime.fromISO('2018-01-01'),
    gender: 'Male',
    nationality: 'Ghanaian',
    residentialLocation: 'Accra',
    medicalInfo: 'None',
  })
  const enrollment = await Enrollment.create({
    schoolId: opts.school.id,
    levelId: opts.levelId,
    swimYearId: opts.swimYearId,
    learnerId: learner.id,
    termId: opts.termId ?? null,
    status: EnrollmentStatus.ACTIVE,
    price: 0,
    currency: 'GHS',
    swimmingClassId: opts.swimmingClassId ?? null,
  })
  return { signup, learner, enrollment }
}
