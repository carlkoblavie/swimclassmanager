import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import CurriculumClassMoveService from '#services/curriculum_class_move_service'
import CurriculumClassMoveException from '#exceptions/curriculum_class_move_exception'

export default class MoveCurriculumClass extends BaseCommand {
  static commandName = 'curriculum:move-class'
  static description =
    "Move a library class to another curriculum's stage (by name), and its scheduled classes to that curriculum's level " +
    'and its same-named stage, lessons kept. Refuses, changing nothing, if a child is placed on such a class or anything cannot move.'
  static options = { startApp: true }

  @args.string({ description: 'The library class: id or exact name' })
  declare curriculumClass: string

  @args.string({ description: 'The target curriculum: id or exact name' })
  declare curriculum: string

  @args.string({ description: "Name of the target curriculum's stage" })
  declare stage: string

  @flags.string({
    description:
      'The curriculum (id or name) to move it out of, when it is placed in more than one',
  })
  declare from?: string

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    const service = await this.app.container.make(CurriculumClassMoveService)
    let summary
    try {
      summary = await service.move(this.curriculumClass, this.curriculum, this.stage, {
        from: this.from,
        dryRun: this.dryRun,
      })
    } catch (error) {
      if (error instanceof CurriculumClassMoveException) {
        this.logger.error(error.message)
        this.exitCode = 1
        return
      }
      throw error
    }

    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }
    const { from, to } = summary
    this.logger.info(
      `"${summary.curriculumClass.name}" (${summary.curriculumClass.id}), placement ${summary.placementId}: ` +
        `${from.curriculumName} / ${from.stageName} -> ${to.curriculumName} / ${to.stageName} (position ${to.position})`
    )
    for (const moved of summary.movedClasses) {
      this.logger.info(
        `  moved class ${moved.code} (${moved.id}), cycle ${moved.termId ?? 'none'}, ${moved.lessons} lesson(s): ` +
          `level ${moved.fromLevelId} stage ${moved.fromStageId} -> level ${moved.toLevelId} stage ${moved.toStageId}`
      )
      const { skillLinks: skills, drillLinks: drills } = moved
      if (skills.repointed + skills.cleared + drills.repointed + drills.cleared > 0) {
        this.logger.info(
          `    stage links: skills ${skills.repointed} re-pointed, ${skills.cleared} cleared; ` +
            `drills ${drills.repointed} re-pointed, ${drills.cleared} cleared`
        )
      }
    }
    if (summary.movedClasses.length === 0) {
      this.logger.info('  no scheduled classes to move')
    }
    for (const left of summary.untouchedClasses) {
      this.logger.warning(
        `  left class ${left.code} (${left.id}) on level ${left.levelId}: that level does not follow ${from.curriculumName}`
      )
    }
    this.logger.success(this.dryRun ? 'Move dry run complete.' : 'Moved.')
  }
}
