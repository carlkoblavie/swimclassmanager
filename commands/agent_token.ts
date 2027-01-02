import { args, BaseCommand, flags } from '@adonisjs/core/ace'
import Membership from '#models/membership'
import AgentAuthService, { canConnect } from '#services/agent_auth_service'

/** Prints a test token for the MCP endpoint, acting as a member. For testing tools from scripts. */
export default class AgentToken extends BaseCommand {
  static commandName = 'agent:token'
  static description = 'Create a 30-day test token for the MCP endpoint, acting as a member'
  static options = { startApp: true }

  @args.string({ description: 'The member’s email' })
  declare email: string

  @flags.number({ description: 'The school (defaults to the member’s active school)' })
  declare schoolId?: number

  async run() {
    const membership = await Membership.query()
      .whereHas('user', (userQuery) => userQuery.where('email', this.email))
      .if(this.schoolId, (query) => query.where('schoolId', this.schoolId!))
      .preload('roles')
      .preload('user')
      .first()
    if (!membership || !(await canConnect(membership))) {
      this.logger.error('No active membership with agent access for that email.')
      this.exitCode = 1
      return
    }
    const token = await new AgentAuthService().createTestToken(membership)
    this.logger.info(`Test token for ${this.email} (school ${membership.schoolId}), valid 30 days:`)
    console.log(token)
  }
}
