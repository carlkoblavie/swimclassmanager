import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Curriculum from '#models/curriculum'
import CurriculumStage from '#models/curriculum_stage'
import CurriculumStageClass from '#models/curriculum_stage_class'
import type Level from '#models/level'
import Organisation from '#models/organisation'
import Program from '#models/program'
import CurriculumImportService, { curriculumNameFor } from '#services/curriculum_import_service'
import CurriculumPrerequisiteService from '#services/curriculum_prerequisite_service'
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

/**
 * Creates draft curricula from an organisation's Program Levels, as the old
 * Curriculum "Import from a Program" page did, for the production deploy. A
 * Level whose curriculum (its name without the school and Full/Half/Quarter)
 * already exists is skipped, so the command can be re-run safely.
 */
export default class ImportCurricula extends BaseCommand {
  static commandName = 'curriculum:import'
  static description = "Create curricula from an organisation's Program Levels"
  static options: CommandOptions = { startApp: true }

  @flags.number({ description: 'Organisation whose Programs to import' })
  declare organisation: number

  @flags.array({
    description: 'Program id to import (repeatable); omit for every program not yet imported',
  })
  declare program: string[]

  @flags.boolean({
    description: 'Publish each new curriculum (left as draft when it has warnings)',
  })
  declare publish: boolean

  @flags.boolean({ description: 'Report what would be imported without saving' })
  declare dryRun: boolean

  async run() {
    if (!this.organisation) {
      return this.fail('Pass --organisation=<id>.')
    }
    const organisation = await Organisation.find(this.organisation)
    if (!organisation) {
      return this.fail(`No organisation with id ${this.organisation}.`)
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
    const taken = new Map(
      existing.map((curriculum) => [normalised(curriculum.name), curriculum.name])
    )

    const imports = await this.app.container.make(CurriculumImportService)
    const prerequisites = await this.app.container.make(CurriculumPrerequisiteService)

    this.logger.info(`${this.dryRun ? 'Dry run: ' : ''}${organisation.name}`)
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
          this.logger.log(`  Skipped ${level.name}: already imported as ${already}`)
          continue
        }
        if (stageCount(level) === 0) {
          this.logger.log(`  Skipped ${level.name}: no stages`)
          continue
        }
        taken.set(normalised(name), name)

        if (this.dryRun) {
          this.logger.log(
            `  Would import ${level.name} as ${name}: ${stages(stageCount(level))}${this.publish ? ', then publish' : ''}`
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
  }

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

    let status = 'draft'
    if (this.publish) {
      // As the curriculum page: a curriculum with warnings (a class without skills, a
      // prerequisite out of order) is not published.
      const warnings = await prerequisites.warningsFor(curriculum.id)
      if (warnings.length > 0) {
        status = `draft, not published: ${warnings.length === 1 ? '1 warning' : `${warnings.length} warnings`}`
      } else {
        curriculum.status = 'published'
        await curriculum.save()
        status = 'published'
      }
    }

    this.logger.log(
      `  Imported ${level.name} as ${curriculum.name}: ${stages(stageTotal)}, ${classes(classTotal)} (${status})`
    )
    if (skippedSkills.length > 0) {
      this.logger.log(
        `    Left out ${skippedSkills.length === 1 ? '1 skill' : `${skippedSkills.length} skills`} hidden or archived in the Skill Bank: ${skippedSkills.join(', ')}`
      )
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
