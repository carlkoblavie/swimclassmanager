import { readFile } from 'node:fs/promises'
import { BaseCommand, flags } from '@adonisjs/core/ace'
import Organisation from '#models/organisation'
import SkillBankReplaceService, {
  type ReplacementSkillRow,
} from '#services/skill_bank_replace_service'

export default class ReplaceSkillBank extends BaseCommand {
  static commandName = 'skills:replace-bank'
  static description =
    "Replace an organisation's Skill Bank with the skills in a JSON file (family, concept, name, passCriteria, description)"
  static options = { startApp: true }

  @flags.number({ description: 'Organisation whose bank is replaced', required: true })
  declare organisationId: number

  @flags.string({ description: 'Path to a JSON array of skill rows', required: true })
  declare file: string

  async run() {
    const organisation = await Organisation.findOrFail(this.organisationId)
    const rows = JSON.parse(await readFile(this.file, 'utf8')) as ReplacementSkillRow[]

    const service = await this.app.container.make(SkillBankReplaceService)
    const summary = await service.replace(organisation.id, rows)

    for (const rename of summary.renamed) {
      this.logger.info(`Renamed repeated "${rename.from}" to "${rename.to}"`)
    }
    this.logger.success(
      `${organisation.name}: ${summary.familiesUsed} families (${summary.familiesHidden} hidden), ` +
        `${summary.skillsRetired} skills retired, ${summary.globalSkillsHidden} global skills hidden, ` +
        `${summary.skillsAdded} added, ${summary.skillsReused} reused by name.`
    )
  }
}
