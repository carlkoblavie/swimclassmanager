import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { UserFactory } from '#database/factories/user_factory'
import { SchoolFactory } from '#database/factories/school_factory'
import { SwimmingClassFactory } from '#database/factories/swimming_class_factory'
import ClassLesson from '#models/class_lesson'
import SchoolActivity from '#models/school_activity'
import SchoolActivityCategory from '#models/school_activity_category'
import SkillBankSkill from '#models/skill_bank_skill'
import { seedRoles, joinSchool, seedLinkedLevel, seedSwimYear } from '#tests/helpers'
import { LessonActivityCategoryPurpose } from '#values/lesson_activity_category_purpose'
import { LessonActivityLeader } from '#values/lesson_activity_leader'
import { SkillBankFamilyKey } from '#values/skill_bank_family'
import { RoleName } from '#values/role'

function bankSkill(organisationId: number, name: string) {
  return SkillBankSkill.create({
    organisationId,
    sourceType: 'custom',
    sourceKey: null,
    sourceVersion: null,
    family: SkillBankFamilyKey.WATER_COMFORT_ORIENTATION,
    name,
    description: null,
    passCriteria: `${name} pass criteria`,
    position: 1,
    isActive: true,
    createdByUserId: null,
  })
}

async function activity(
  organisationId: number,
  categoryId: number,
  name: string,
  tags: { levelId?: number; levelStageId?: number; skillBankSkillIds?: number[] } = {}
) {
  const created = await SchoolActivity.create({
    organisationId,
    schoolActivityCategoryId: categoryId,
    levelId: tags.levelId ?? null,
    levelStageId: tags.levelStageId ?? null,
    name,
    focusArea: null,
    ledBy: LessonActivityLeader.INSTRUCTOR,
    description: `${name} description`,
    successCue: null,
    durationMinutes: 5,
    position: 1,
    isActive: true,
  })
  for (const skillBankSkillId of tags.skillBankSkillIds ?? []) {
    await db.table('school_activity_skill_bank_skills').insert({
      school_activity_id: created.id,
      skill_bank_skill_id: skillBankSkillId,
    })
  }
  return created
}

test.group('Class Activity Bank scope', (group) => {
  group.each.setup(async () => {
    const truncate = await testUtils.db().truncate()
    await seedRoles()
    return truncate
  })

  test('activity bank shows untagged and skill-matched activities only', async ({
    visit,
    route,
    browserContext,
  }) => {
    const manager = await UserFactory.apply('completed').create()
    const school = await SchoolFactory.merge({ createdByUserId: manager.id }).create()
    await joinSchool(manager, school, RoleName.ADMINISTRATOR)
    const organisationId = school.organisationId
    const { term } = await seedSwimYear(school)
    const linked = await seedLinkedLevel(school)
    const other = await seedLinkedLevel(school)
    const curriculumClass = linked.curriculumClasses[0][0]

    const kick = await bankSkill(organisationId, 'Flutter kick')
    const dive = await bankSkill(organisationId, 'Surface dive')
    await curriculumClass.related('skills').attach([kick.id])

    const swimmingClass = await SwimmingClassFactory.merge({
      schoolId: school.id,
      termId: term.id,
      levelId: linked.level.id,
      levelStageId: linked.levelStages[0].id,
      curriculumClassId: curriculumClass.id,
      name: curriculumClass.name,
    }).create()
    await ClassLesson.create({
      swimmingClassId: swimmingClass.id,
      date: DateTime.now().plus({ days: 14 }).startOf('day'),
    })

    const category = await SchoolActivityCategory.create({
      organisationId,
      name: 'Scope Check',
      purpose: LessonActivityCategoryPurpose.CORE_SKILLS,
      position: 99,
      isActive: true,
    })
    // Tagged with another Level's stage but with no skill: in scope.
    await activity(organisationId, category.id, 'Other stage float', {
      levelId: other.level.id,
      levelStageId: other.levelStages[1].id,
    })
    await activity(organisationId, category.id, 'Kick on the wall', {
      skillBankSkillIds: [kick.id],
    })
    await activity(organisationId, category.id, 'Dive for rings', {
      skillBankSkillIds: [dive.id],
    })

    await browserContext.loginAs(manager)
    const page = await visit(route('swimming_classes.show', { id: swimmingClass.id }))
    await page
      .getByRole('button', { name: /^Edit lesson / })
      .first()
      .click()
    await page.getByRole('button', { name: 'Add to Scope Check' }).click()
    await page.getByRole('button', { name: /^All bank \(/ }).click()

    await page.assertVisible(page.getByText('Other stage float').first())
    await page.assertVisible(page.getByText('Kick on the wall').first())
    await page.assertNotExists(page.getByText('Dive for rings'))
  })
})
