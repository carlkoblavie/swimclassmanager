import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { PlanRename } from '#services/plan_rename_service'
import PlanRenameException from '#exceptions/plan_rename_exception'

const RENAME_PATTERN = /^(\d+)=(.+)$/
const TRAILING_LESSONS_PATTERN = /^(.*):(\d+)$/

/** Parses one `<planId>=<name>[:<lessonsPerCycle>]` argument. */
export function parsePlanRename(raw: string): PlanRename {
  const match = RENAME_PATTERN.exec(raw)
  if (!match) {
    throw new Error(`"${raw}" is not a valid rename: expected <planId>=<name>[:<lessonsPerCycle>].`)
  }

  const planId = Number(match[1])
  let rest = match[2]
  let lessonsPerCycle: number | undefined
  const lessonsMatch = TRAILING_LESSONS_PATTERN.exec(rest)
  if (lessonsMatch) {
    rest = lessonsMatch[1]
    lessonsPerCycle = Number(lessonsMatch[2])
  }

  const name = rest.trim()
  if (!name) {
    throw new Error(`"${raw}" is not a valid rename: name cannot be empty.`)
  }

  return { planId, name, lessonsPerCycle }
}

export default class RenamePlans extends BaseCommand {
  static commandName = 'plans:rename'
  static description =
    'Rename one or more plans and optionally set their lessons per cycle. Each argument is ' +
    '<planId>=<name>[:<lessonsPerCycle>], e.g. plans:rename 1=Full:30 2=Half:20 3=Quarter:10. ' +
    'Refuses, changing nothing, if any id is unknown or the given plans span more than one organisation.'
  static options = { startApp: true }

  @args.spread({ description: 'Renames, each <planId>=<name>[:<lessonsPerCycle>]' })
  declare renames: string[]

  @flags.boolean({ description: 'Report what would be done without saving' })
  declare dryRun: boolean

  async run() {
    let parsed: PlanRename[]
    try {
      parsed = this.renames.map(parsePlanRename)
    } catch (error) {
      this.logger.error((error as Error).message)
      this.exitCode = 1
      return
    }

    // Loaded here, not at the top: the service pulls in a validator that needs
    // Lucid's vine rules, which only exist once the app has booted. A top-level
    // import breaks every ace command while ace scans the commands folder.
    const { default: PlanRenameService } = await import('#services/plan_rename_service')
    const service = await this.app.container.make(PlanRenameService)
    let summary
    try {
      summary = await service.rename(parsed, { dryRun: this.dryRun })
    } catch (error) {
      if (error instanceof PlanRenameException) {
        this.logger.error(error.message)
        this.exitCode = 1
        return
      }
      throw error
    }

    if (this.dryRun) {
      this.logger.info('Dry run: nothing is saved.')
    }
    for (const change of summary.changes) {
      const lessons =
        change.lessonsPerCycleBefore === change.lessonsPerCycleAfter
          ? ''
          : `, lessons/cycle ${change.lessonsPerCycleBefore} -> ${change.lessonsPerCycleAfter}`
      this.logger.info(
        `Plan ${change.planId}: "${change.nameBefore}" -> "${change.nameAfter}"${lessons}`
      )
    }
    this.logger.success(this.dryRun ? 'Plan rename dry run complete.' : 'Renamed.')
  }
}
