import { BaseTransformer } from '@adonisjs/core/transformers'
import LevelTransformer from '#transformers/level_transformer'
import PlanTransformer from '#transformers/plan_transformer'
import type Program from '#models/program'
import type Level from '#models/level'
import type Plan from '#models/plan'
import type SchoolLevelSetting from '#models/school_level_setting'
import type { TransformedInstructor } from '#transformers/swimming_class_transformer'

export default class ProgramTransformer extends BaseTransformer<Program> {
  constructor(
    resource: Program,
    protected schoolId: number,
    protected stageInstructors: Map<number, TransformedInstructor[]> = new Map()
  ) {
    super(resource)
  }

  toObject() {
    const preloaded = this.resource.$preloaded as { levels?: Level[] }
    const levels = preloaded.levels ?? this.resource.levels ?? []

    return {
      ...this.pick(this.resource, ['id', 'code', 'name', 'description']),
      isActive: this.resource.isActive,
      levels: LevelTransformer.transform(levels, this.schoolId, this.stageInstructors),
    }
  }

  /** A program card on the Programs landing pane; needs `withCount('levels')`. */
  forCard() {
    return {
      ...this.pick(this.resource, ['id', 'name', 'description']),
      isActive: this.resource.isActive,
      levelCount: Number(this.resource.$extras.levels_count ?? 0),
    }
  }

  forEdit() {
    const preloaded = this.resource.$preloaded as { levels?: Level[] }
    const levels = preloaded.levels ?? this.resource.levels ?? []
    return {
      ...this.pick(this.resource, ['id', 'code', 'name', 'description']),
      levels: levels.map((level) => ({
        id: level.id,
        code: level.code,
        name: level.name,
        ageGroup: level.ageGroup,
        description: level.description,
        classesCount: level.classesCount,
        audience: level.audience,
        curriculumId: level.curriculumId,
        stageCount: level.stageCount,
        // Read-only: a level's stages follow its curriculum link.
        stages: (level.stages ?? []).map((stage) => ({
          id: stage.id,
          name: stage.name,
          position: stage.position,
        })),
      })),
    }
  }

  /**
   * A program on the Plans menu: its Levels with their plans as this school
   * sells them. Needs `levels` preloaded with `schoolLevelSettings` (this
   * school) and `plans` (with `schoolPlanSettings` for this school).
   */
  forPlans() {
    const preloaded = this.resource.$preloaded as { levels?: Level[] }
    const levels = preloaded.levels ?? []

    return {
      ...this.pick(this.resource, ['id', 'name']),
      isActive: this.resource.isActive,
      levels: levels.map((level) => {
        const levelPreloaded = level.$preloaded as {
          schoolLevelSettings?: SchoolLevelSetting[]
          plans?: Plan[]
        }
        const setting = (levelPreloaded.schoolLevelSettings ?? []).find(
          (row) => row.schoolId === this.schoolId
        )
        return {
          id: level.id,
          name: level.name,
          availableAtSchool: setting?.available ?? true,
          // Built directly: a nested transformer inside a mapped array is not unwrapped.
          plans: (levelPreloaded.plans ?? []).map((plan) =>
            new PlanTransformer(plan, this.schoolId).toObject()
          ),
        }
      }),
    }
  }
}
