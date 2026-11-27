import { BaseCommand, flags } from '@adonisjs/core/ace'
import Organisation from '#models/organisation'
import SkillBankFamilyService from '#services/skill_bank_family_service'
import SkillBankService from '#services/skill_bank_service'

export default class ImportLegacySkills extends BaseCommand {
  static commandName = 'skills:import-legacy'
  static description = 'Import existing stage skills into each organisation skills bank'
  static options = { startApp: true }

  @flags.number({
    description: 'Import legacy skills into one organisation bank',
  })
  declare organisationId?: number

  @flags.boolean({
    description: 'Import legacy skills into every organisation bank',
  })
  declare all: boolean

  async run() {
    const organisations = await this.organisationsToImport()
    if (organisations.length === 0) {
      this.logger.info('No organisations found.')
      return
    }

    const bank = new SkillBankService()
    const families = new SkillBankFamilyService()
    await bank.ensureDefaults()

    let totalImported = 0
    let totalSkipped = 0
    for (const organisation of organisations) {
      await families.ensureDefaults(organisation.id)
      const summary = await bank.syncLegacyStageSkills(organisation.id)
      totalImported += summary.imported
      totalSkipped += summary.skipped

      this.logger.info(
        `${organisation.name}: imported ${summary.imported}, skipped ${summary.skipped}`
      )
    }

    this.logger.success(
      `Legacy skills import complete. Imported ${totalImported}, skipped ${totalSkipped}.`
    )
  }

  private async organisationsToImport(): Promise<Organisation[]> {
    if (this.organisationId) {
      return [await Organisation.findOrFail(this.organisationId)]
    }

    const organisations = await Organisation.query().orderBy('id')
    if (this.all || organisations.length <= 1) {
      return organisations
    }

    this.logger.error('Multiple organisations found. Pass --organisation-id=<id> or --all.')
    this.exitCode = 1
    return []
  }
}
