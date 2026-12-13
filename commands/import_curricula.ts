import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import type Level from '#models/level'
import Organisation from '#models/organisation'
import Program from '#models/program'
import CurriculumImportService, { curriculumNameFor } from '#services/curriculum_import_service'
import CurriculumPrerequisiteService, {
  type CurriculumWarning,
} from '#services/curriculum_prerequisite_service'
import { byName } from '#services/natural_sort'

function normalised(name: string) {
  return name.trim().toLowerCase()
}

function stages(count: number) {
  return `${count} ${count === 1 ? 'stage' : 'stages'}`
}

function classes(count: number) {
  return `${count} ${count === 1 ? 'class' : 'classes'}`
}

/** "3 classes without skills, 1 prerequisite placed later": a curriculum's warnings, counted. */
function summary(warnings: CurriculumWarning[]) {
  const count = (reason: CurriculumWarning['reason']) =>
    warnings.filter((warning) => warning.reason === reason).length
  const parts: string[] = []
  const noSkills = count('no_skills')
  const later = count('placed_later')
  const missing = count('missing')
  if (noSkills) parts.push(`${classes(noSkills)} without skills`)
  if (later) parts.push(`${later} ${later === 1 ? 'prerequisite' : 'prerequisites'} placed later`)
  if (missing) {
    parts.push(
      `${missing} ${missing === 1 ? 'prerequisite' : 'prerequisites'} not in the curriculum`
    )
  }
  return parts.join(', ')
}

function describe(warning: CurriculumWarning) {
  const where = `${warning.code} ${warning.className}`
  if (warning.reason === 'no_skills') return `${where}: no skills`
  if (warning.reason === 'placed_later') {
    return `${where}: prerequisite ${warning.prerequisiteName} is placed later`
  }
  return `${where}: prerequisite ${warning.prerequisiteName} is not in this curriculum`
}

/**
 * Creates draft curricula from an organisation's Program Levels, as the old
 * Curriculum "Import from a Program" page did, for the production deploy. A
 * Level whose curriculum (its name without the school and Full/Half/Quarter)
 * already exists is skipped, so the command can be re-run safely.
 */
export default class ImportCurricula extends BaseCommand {
  static commandName = 'curriculum:import'
  static description = "Create curricula from an organisation's Program Levels"
  static help = [
    'A Level whose curriculum already exists is skipped. Existing curricula are matched to Levels by curriculum name, as levels:link-curricula links them, so --publish also publishes an existing draft of that name. A --dry-run predicts the outcome for existing drafts only; a new import prints "publish outcome not checked in dry run".',
    'With --publish, the exit code is 1 when any curriculum is left as a draft.',
  ]
  static options: CommandOptions = { startApp: true }

  @flags.number({ description: 'Organisation whose Programs to import', required: true })
  declare organisation: number

  @flags.array({
    description: 'Program id to import (repeatable); omit for every program not yet imported',
  })
  declare program: string[]

  @flags.boolean({
    description:
      'Publish each new curriculum, and drafts already imported (left as draft when it has warnings)',
  })
  declare publish: boolean

  @flags.boolean({ description: 'With --publish: publish despite warnings, listing each one' })
  declare force: boolean

  @flags.boolean({ description: 'Report what would be imported without saving' })
  declare dryRun: boolean

  async run() {
    const organisation = await Organisation.find(this.organisation)
    if (!organisation) {
      return this.fail(`No organisation with id ${this.organisation}.`)
    }

    if (this.force && !this.publish) {
      return this.fail('--force only works together with --publish.')
    }

    const programIds = (this.program ?? []).map(Number)
    if (programIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      return this.fail('--program takes a program id.')
    }

    const programs = await Program.query()
      .withScopes((scopes) => scopes.forOrganisation(organisation.id))
      .if(programIds.length > 0, (query) => query.whereIn('id', programIds))
      .preload('levels', (levels) => levels.withCount('stages').orderBy('code').orderBy('id'))
    const missing = programIds.filter((id) => !programs.some((program) => program.id === id))
    if (missing.length > 0) {
      return this.fail(`No program with id ${missing.join(', ')} in ${organisation.name}.`)
    }
    programs.sort((a, b) => byName(a.name, b.name) || a.id - b.id)

    // Curricula the organisation already has, by name: a Level whose curriculum exists is imported.
    const existing = await Curriculum.query().where('organisationId', organisation.id)
    const taken = new Map<string, Curriculum | string>(
      existing.map((curriculum) => [normalised(curriculum.name), curriculum])
    )
    // Existing drafts already published (or checked) in this run, so each is reported once.
    const handled = new Set<number>()

    const imports = await this.app.container.make(CurriculumImportService)
    const prerequisites = await this.app.container.make(CurriculumPrerequisiteService)

    this.logger.info(
      `${this.dryRun ? 'Dry run: ' : ''}${organisation.name} (organisation ${organisation.id})`
    )
    if (programs.length === 0) {
      this.logger.log('  No programs to import.')
    }
    for (const program of programs) {
      this.logger.info(program.name)
      // The Level with the most stages first, so Full is imported before its Half or Quarter.
      const levels = [...program.levels].sort((a, b) => stageCount(b) - stageCount(a))
      if (levels.length === 0) {
        this.logger.log('  Skipped: no levels')
      }
      for (const level of levels) {
        const name = curriculumNameFor(level.name)
        const already = taken.get(normalised(name))
        if (already) {
          const alreadyName = typeof already === 'string' ? already : already.name
          this.logger.log(`  Skipped ${level.name}: already imported as ${alreadyName}`)
          if (
            this.publish &&
            typeof already !== 'string' &&
            already.status === 'draft' &&
            !handled.has(already.id)
          ) {
            handled.add(already.id)
            try {
              await this.publishExisting(already, prerequisites)
            } catch (error) {
              this.logger.error(`  Failed ${already.name}: ${(error as Error).message}`)
              this.failedPublish.push(already.name)
              this.exitCode = 1
            }
          }
          continue
        }
        if (stageCount(level) === 0) {
          this.logger.log(`  Skipped ${level.name}: no stages`)
          continue
        }
        taken.set(normalised(name), name)

        if (this.dryRun) {
          this.logger.log(
            `  Would import ${level.name} as ${name}: ${stages(stageCount(level))}${this.publish ? ' (publish outcome not checked in dry run)' : ''}`
          )
          continue
        }

        try {
          await this.importLevel(organisation.id, level, imports, prerequisites)
        } catch (error) {
          this.logger.error(`  Failed ${level.name}: ${(error as Error).message}`)
          this.exitCode = 1
        }
      }
    }

    if (this.leftAsDraft.length > 0) {
      const count = this.leftAsDraft.length
      this.logger.error(
        `${count} ${count === 1 ? 'curriculum' : 'curricula'} ${this.dryRun ? 'would be ' : ''}left as draft: ${this.leftAsDraft.join(', ')}`
      )
      this.exitCode = 1
    }
    if (this.failedPublish.length > 0) {
      this.logger.error(`Failed to publish (still draft): ${this.failedPublish.join(', ')}`)
      this.exitCode = 1
    }
  }

  /** Existing drafts whose publish threw, so they are named in the final summary. */
  private failedPublish: string[] = []

  /** Curricula --publish left (or, in a dry run, would leave) as drafts. */
  private leftAsDraft: string[] = []

  private async importLevel(
    organisationId: number,
    level: Level,
    imports: CurriculumImportService,
    prerequisites: CurriculumPrerequisiteService
  ) {
    const { curriculum, skippedSkills } = await imports.importLevel(organisationId, level.id)
    const newStages = await CurriculumStage.query().where('curriculumId', curriculum.id)
    const placements = await CurriculumStageClass.query().where('curriculumId', curriculum.id)
    const stageTotal = newStages.length
    const classTotal = placements.length

    this.logger.log(
      `  Imported ${level.name} as ${curriculum.name}: ${stages(stageTotal)}, ${classes(classTotal)}`
    )
    if (skippedSkills.length > 0) {
      this.logger.log(
        `    Left out ${skippedSkills.length === 1 ? '1 skill' : `${skippedSkills.length} skills`} hidden or archived in the Skill Bank: ${skippedSkills.join(', ')}`
      )
    }
    if (this.publish) {
      await this.publishCurriculum(curriculum, prerequisites)
    }
  }

  /** --publish on a curriculum a previous run imported and left as a draft. */
  private async publishExisting(
    curriculum: Curriculum,
    prerequisites: CurriculumPrerequisiteService
  ) {
    if (!this.dryRun) {
      return this.publishCurriculum(curriculum, prerequisites, true)
    }
    // Checking an existing curriculum writes nothing, so a dry run can say what would happen.
    const warnings = await prerequisites.warningsFor(curriculum.id)
    if (warnings.length === 0) {
      this.logger.log(`  Would publish existing draft ${curriculum.name} (matched by name)`)
    } else if (this.force) {
      this.logger.log(
        `  Would publish existing draft ${curriculum.name} (matched by name) despite ${summary(warnings)}`
      )
    } else {
      this.leftAsDraft.push(curriculum.name)
      this.logger.log(
        `  Would leave ${curriculum.name} as draft (existing draft matched by name): ${summary(warnings)}`
      )
    }
  }

  /**
   * As the curriculum page: a curriculum with warnings (a class without skills,
   * a prerequisite out of order) stays a draft, unless --force publishes it anyway.
   */
  private async publishCurriculum(
    curriculum: Curriculum,
    prerequisites: CurriculumPrerequisiteService,
    existing = false
  ) {
    const warnings = await prerequisites.warningsFor(curriculum.id)
    const matched = existing ? ' (existing draft matched by name)' : ''
    if (warnings.length > 0 && !this.force) {
      this.leftAsDraft.push(curriculum.name)
      this.logger.log(
        `  Left ${curriculum.name} as draft${matched}: ${summary(warnings)} — publish in the app or re-run with --publish --force`
      )
      return
    }
    const verb = existing ? 'Published existing draft' : 'Published'
    curriculum.status = 'published'
    await curriculum.save()
    if (warnings.length === 0) {
      this.logger.log(`  ${verb} ${curriculum.name}${existing ? ' (matched by name)' : ''}`)
      return
    }
    this.logger.log(
      `  ${verb} ${curriculum.name}${existing ? ' (matched by name)' : ''} despite ${summary(warnings)} (--force):`
    )
    for (const warning of warnings) {
      this.logger.log(`    ${describe(warning)}`)
    }
  }

  private fail(message: string) {
    this.logger.error(message)
    this.exitCode = 1
  }
}

function stageCount(level: Level) {
  return Number(level.$extras.stages_count ?? 0)
}
