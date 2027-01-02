import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import type AgentGrant from '#models/agent_grant'
import {
  AgentToolError,
  FIND_LIMIT,
  LESSON_SPAN_DAYS,
  findLearners,
  viewLessons,
} from '#services/agent_read_tools'

/** A tool result as JSON text plus structured content; refusals come back as tool errors. */
async function reply(run: () => Promise<Record<string, unknown>>) {
  try {
    const result = await run()
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result) }],
      structuredContent: result,
    }
  } catch (error) {
    if (error instanceof AgentToolError) {
      return { content: [{ type: 'text' as const, text: error.message }], isError: true }
    }
    throw error
  }
}

/**
 * The MCP server an agent talks to, built per request for one connection. Every tool acts with
 * the connection's member, in their school, with their permissions.
 */
export function buildAgentServer(grant: AgentGrant): McpServer {
  const server = new McpServer({ name: 'swim-class-manager', version: '1.0.0' })
  const membership = grant.membership

  server.registerTool(
    'who_am_i',
    {
      title: 'Who am I',
      description:
        'The Swim Class Manager member this connection acts as: their name, school and roles. ' +
        'Call it to confirm the connection works or before acting for the member.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const user = membership.user
      const roles = membership.roles.map((role) => role.name)
      const name = user.fullName || user.email
      return {
        content: [
          {
            type: 'text',
            text: `Connected as ${name} (${user.email}) at ${membership.school.name}. Roles: ${roles.join(', ') || 'none'}.`,
          },
        ],
        structuredContent: { name, email: user.email, school: membership.school.name, roles },
      }
    }
  )

  server.registerTool(
    'find_learners',
    {
      title: 'Find learners',
      description:
        "Search this swim year's learners and their families, as the Enrolment page lists them. " +
        'query matches learner or parent names, the parent email, or a phone number in any format. ' +
        'Filter by level name, status, needs_stages (on a plan but no stages yet) or owes (still owes money, ' +
        'only for members who see Finance). Withdrawn learners appear only with status "withdrawn". ' +
        `Returns at most ${FIND_LIMIT} learners; "more" counts the rest, so narrow the search when it is above 0. ` +
        'Teachers and assistant coaches see only learners on their own stages.',
      inputSchema: {
        query: z.string().max(100).optional(),
        level: z.string().max(100).optional(),
        status: z.enum(['pending', 'active', 'paused', 'withdrawn']).optional(),
        needs_stages: z.boolean().optional(),
        owes: z.boolean().optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (input) =>
      reply(() =>
        findLearners(membership, {
          query: input.query,
          level: input.level,
          status: input.status,
          needsStages: input.needs_stages,
          owes: input.owes,
        })
      )
  )

  server.registerTool(
    'view_lessons',
    {
      title: 'View lessons',
      description:
        'Lessons between from and to (dates like 2027-01-15, Africa/Accra; default today and the next 6 days, ' +
        `at most ${LESSON_SPAN_DAYS} days), with time, class, level, stage, instructors, plan status ` +
        '(none, draft, submitted, approved), enrolled learners and, once marked, attendance. ' +
        'class_name filters by class, level or stage name; plan_status filters by plan status, so ' +
        'plan_status "submitted" lists plans waiting for review. Pass lesson_id for one lesson with its ' +
        'objectives and planned activities. Teachers and assistant coaches see only their own lessons.',
      inputSchema: {
        from: z.string().max(10).optional(),
        to: z.string().max(10).optional(),
        class_name: z.string().max(100).optional(),
        lesson_id: z.number().int().positive().optional(),
        plan_status: z.enum(['none', 'draft', 'submitted', 'approved']).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (input) =>
      reply(() =>
        viewLessons(membership, {
          from: input.from,
          to: input.to,
          className: input.class_name,
          lessonId: input.lesson_id,
          planStatus: input.plan_status,
        })
      )
  )

  return server
}
