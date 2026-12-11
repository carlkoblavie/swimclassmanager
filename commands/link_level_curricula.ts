import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Organisation from '#models/organisation'
import LevelCurriculumLinker from '#services/level_curriculum_linker'

export default class LinkLevelCurricula extends BaseCommand {
  static commandName = 'levels:link-curricula'
  static description = 'Link existing Levels to their organisation curricula by name'
  static options: CommandOptions = { startApp: true }

  @flags.number({ description: 'Organisation whose Levels to link' })
  declare organisation: number

  @flags.boolean({ description: 'Report what would be linked without saving' })
  declare dryRun: boolean

  async run() {
    if (!this.organisation) {
      this.logger.error('Pass --organisation=<id>.')
      this.exitCode = 1
      return
    }
    const organisation = await Organisation.find(this.organisation)
    if (!organisation) {
      this.logger.error(`No organisation with id ${this.organisation}.`)
      this.exitCode = 1
      return
    }

    const report = await new LevelCurriculumLinker().run(organisation.id, {
      dryRun: this.dryRun,
    })

    this.logger.info(`${this.dryRun ? 'Dry run: ' : ''}${organisation.name}`)
    this.print(this.dryRun ? 'Would link' : 'Linked', report.linked)
    this.print('Already linked', report.alreadyLinked)
    this.print(
      'Skipped',
      report.skipped.map((entry) => `${entry.level}: ${entry.reason}`)
    )
  }

  private print(title: string, lines: string[]) {
    this.logger.info(`${title} (${lines.length})`)
    for (const line of lines) {
      this.logger.log(`  ${line}`)
    }
  }
}
