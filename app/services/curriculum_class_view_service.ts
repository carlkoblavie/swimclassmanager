import { inject } from '@adonisjs/core'
import CurriculumClass from '#models/curriculum_class'
import type CurriculumStage from '#models/curriculum_stage'
import { byName } from '#services/natural_sort'
import CurriculumOutlineService from '#services/curriculum_outline_service'
import SkillBankService from '#services/skill_bank_service'

const skillOption = (skill: { id: number; name: string; family: string }) => ({
  id: skill.id,
  name: skill.name,
  family: skill.family,
})

/**
 * The props of the class page, shared by its two contexts: opened from a placement
 * (its curriculum and stage known) or from the class library (neither known).
 */
@inject()
export default class CurriculumClassViewService {
  constructor(
    private outline: CurriculumOutlineService,
    private skillBank: SkillBankService
  ) {}

  /** `stage` (skills loaded or loadable) and `ladder` (the curriculum's placements) are given in placement context. */
  async propsFor(
    curriculumClass: CurriculumClass,
    organisationId: number,
    context: {
      stage: CurriculumStage
      ladder: { id: number; code: string; classId: number }[]
    } | null
  ) {
    await curriculumClass.load('goals')
    await curriculumClass.load('skills')
    await curriculumClass.load('prerequisites')
    curriculumClass.skills.sort((a, b) => byName(a.name, b.name))
    curriculumClass.prerequisites.sort((a, b) => byName(a.name, b.name))
    const bank = await this.skillBank.forOrganisation(organisationId)
    const coveredIds = new Set(curriculumClass.skills.map((skill) => skill.id))

    let stageSkillIds = new Set<number>()
    let stageSkills: typeof bank = []
    if (context) {
      await context.stage.load('skills', (query) =>
        query.orderBy('curriculum_stage_skills.position')
      )
      stageSkillIds = new Set(context.stage.skills.map((skill) => skill.id))
      const offered = new Set(bank.map((skill) => skill.id))
      stageSkills = context.stage.skills.filter(
        (skill) => offered.has(skill.id) && !coveredIds.has(skill.id)
      )
    }

    const placementOf = new Map((context?.ladder ?? []).map((entry) => [entry.classId, entry]))
    const prerequisiteIds = new Set(curriculumClass.prerequisites.map((entry) => entry.id))
    const candidates = await CurriculumClass.query()
      .where('organisationId', organisationId)
      .whereNot('id', curriculumClass.id)
    candidates.sort((a, b) => byName(a.name, b.name))

    return {
      tree: await this.outline.treeFor(organisationId),
      curriculumClass: {
        id: curriculumClass.id,
        name: curriculumClass.name,
        durationMinutes: curriculumClass.durationMinutes,
        lessonsCount: curriculumClass.lessonsCount,
        mainObjective: curriculumClass.mainObjective,
      },
      goals: curriculumClass.goals.map((goal) => ({ id: goal.id, text: goal.text })),
      skills: curriculumClass.skills.map(skillOption),
      // "+ Add skill" lists the stage's skills first ("From this stage"), then the rest of the bank.
      stageSkills: stageSkills.map(skillOption),
      // Every skill of the stage, covered or not, so the edit drawer can show them together.
      stageSkillIds: [...stageSkillIds],
      bank: bank
        .filter((skill) => !coveredIds.has(skill.id) && !stageSkillIds.has(skill.id))
        .map(skillOption),
      prerequisites: curriculumClass.prerequisites.map((entry) => ({
        id: entry.id,
        name: entry.name,
        placementId: placementOf.get(entry.id)?.id ?? null,
        code: placementOf.get(entry.id)?.code ?? null,
      })),
      prerequisiteOptions: candidates
        .filter((entry) => !prerequisiteIds.has(entry.id))
        .map((entry) => ({ id: entry.id, name: entry.name })),
      usedIn: await this.outline.usedIn(curriculumClass.id, organisationId),
      deleteBlock: await this.outline.deletionBlock(curriculumClass.id),
    }
  }
}
