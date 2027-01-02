import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import type AgentGrant from '#models/agent_grant'
import {
  AgentToolError,
  FIND_LIMIT,
  LESSON_SPAN_DAYS,
  findLearners,
  viewLessons,
  weekAhead,
} from '#services/agent_read_tools'
import {
  BULK_LIMIT,
  addPlans,
  assignStages,
  listPlans,
  pauseLearners,
  resumeLearners,
  reviewLessonPlans,
  signUpLearners,
  updateFamilies,
  withdrawLearners,
} from '#services/agent_write_tools'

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
        'Learners on a sign-up without a plan this swim year, such as imported ones, have status "no_plan" ' +
        'and no enrolment id; add_plan puts them on a plan. ' +
        'Filter by level name, status, needs_stages (on a plan but no stages yet) or owes (still owes money, ' +
        'only for members who see Finance). Withdrawn learners appear only with status "withdrawn". ' +
        `Returns at most ${FIND_LIMIT} learners; "more" counts the rest, so narrow the search when it is above 0. ` +
        'Teachers and assistant coaches see only learners on their own stages.',
      inputSchema: {
        query: z.string().max(100).optional(),
        level: z.string().max(100).optional(),
        status: z.enum(['no_plan', 'pending', 'active', 'paused', 'withdrawn']).optional(),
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

  server.registerTool(
    'assign_stages',
    {
      title: 'Assign stages',
      description:
        "Assign learners' stages, as Assign stages does on the Enrolment page. Stages are assigned in " +
        "order, so name the last stage: each learner gets their level's stages from the first through " +
        `through_stage. Pass enrolment ids from find_learners, at most ${BULK_LIMIT}. ` +
        'Stages are assigned once: learners who already have stages are skipped unless the member is ' +
        'an administrator and explicitly asked to reassign, then pass reassign true. ' +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        enrolment_ids: z.array(z.number().int().positive()).min(1).max(BULK_LIMIT),
        through_stage: z.string().min(1).max(100),
        reassign: z.boolean().optional(),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      reply(() =>
        assignStages(
          grant,
          {
            enrolmentIds: input.enrolment_ids,
            throughStage: input.through_stage,
            reassign: input.reassign ?? false,
          },
          input.confirmation_id
        )
      )
  )

  server.registerTool(
    'list_plans',
    {
      title: 'List plans',
      description:
        'The plans on sale (as on the website), each with its plan id, level, program, price, lessons ' +
        "per cycle and the level's stages in order, and the cycle add_plan bills. Use it to pick a " +
        'plan id for add_plan.',
      annotations: { readOnlyHint: true },
    },
    async () => reply(() => listPlans(membership))
  )

  server.registerTool(
    'add_plan',
    {
      title: 'Add plan',
      description:
        'Put learners on a plan, as Add plan does in the Sign-ups drawer. This is "assign level": the ' +
        "plan sets the learner's level and bills their family on its invoice for the cycle (no email " +
        'goes to parents). A returning learner renews on their own level. Optionally pass ' +
        "through_stage to also assign the level's stages from the first through that one, for learners " +
        `without stages. Learner ids come from find_learners, plan ids from list_plans; at most ${BULK_LIMIT} ` +
        'learners. Call it first without confirmation_id: it changes nothing and returns a preview ' +
        'with prices, family totals, warnings such as debt from earlier cycles, and a confirmation_id. ' +
        'Show the member the preview and wait for their yes in the chat, then call it again with the ' +
        'same arguments and confirmation_id to make the change.',
      inputSchema: {
        learners: z
          .array(
            z.object({
              learner_id: z.number().int().positive(),
              plan_id: z.string().min(1).max(60),
              through_stage: z.string().min(1).max(100).optional(),
            })
          )
          .min(1)
          .max(BULK_LIMIT),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    async (input) =>
      reply(() =>
        addPlans(
          grant,
          {
            learners: input.learners.map((item) => ({
              learnerId: item.learner_id,
              planId: item.plan_id,
              throughStage: item.through_stage,
            })),
          },
          input.confirmation_id
        )
      )
  )

  server.registerTool(
    'pause_learner',
    {
      title: 'Pause learners',
      description:
        "Pause learners' enrolments, as Pause does on the Enrolment page (administrators only). " +
        'Paused learners leave registers, rosters and the Dashboard but keep their plan, stages, ' +
        'credits and debt. reason and resume_on (a date like 2027-02-15) are optional; the date is a ' +
        `reminder only. Enrolment ids come from find_learners, at most ${BULK_LIMIT}. ` +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        enrolment_ids: z.array(z.number().int().positive()).min(1).max(BULK_LIMIT),
        reason: z.string().max(500).optional(),
        resume_on: z.string().max(10).optional(),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      reply(() =>
        pauseLearners(
          grant,
          { enrolmentIds: input.enrolment_ids, reason: input.reason, resumeOn: input.resume_on },
          input.confirmation_id
        )
      )
  )

  server.registerTool(
    'resume_learner',
    {
      title: 'Resume learners',
      description:
        'Resume paused learners, putting them back on registers, rosters and the Dashboard ' +
        `(administrators only). Enrolment ids come from find_learners with status "paused", at most ${BULK_LIMIT}. ` +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        enrolment_ids: z.array(z.number().int().positive()).min(1).max(BULK_LIMIT),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      reply(() =>
        resumeLearners(grant, { enrolmentIds: input.enrolment_ids }, input.confirmation_id)
      )
  )

  server.registerTool(
    'withdraw_learner',
    {
      title: 'Withdraw learners',
      description:
        'Withdraw (offboard) learners who are leaving the school, as Withdraw learner does on the ' +
        'website (administrators only). They leave every class and their lessons from today on; ' +
        'anything they owe stays on Finance; Undo offboarding on the website reverses it. The preview ' +
        'shows what each still owes and how many upcoming lessons they come off; say both to the ' +
        `member. Learner ids come from find_learners, at most ${BULK_LIMIT}; reason is optional. ` +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        learner_ids: z.array(z.number().int().positive()).min(1).max(BULK_LIMIT),
        reason: z.string().max(500).optional(),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async (input) =>
      reply(() =>
        withdrawLearners(
          grant,
          { learnerIds: input.learner_ids, reason: input.reason },
          input.confirmation_id
        )
      )
  )

  server.registerTool(
    'review_lesson_plan',
    {
      title: 'Review lesson plans',
      description:
        'Approve lesson plans or send them back to their instructor with a note, as Review plan does ' +
        'on the Dashboard (head coaches and administrators). Find plans waiting for review with ' +
        'view_lessons plan_status "submitted", and read one with view_lessons lesson_id before ' +
        "deciding. Taught lessons and empty plans can't be reviewed. " +
        `At most ${BULK_LIMIT} lessons. ` +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        reviews: z
          .array(
            z.object({
              lesson_id: z.number().int().positive(),
              decision: z.enum(['approve', 'send_back']),
              note: z.string().max(1000).optional(),
            })
          )
          .min(1)
          .max(BULK_LIMIT),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      reply(() =>
        reviewLessonPlans(
          grant,
          {
            reviews: input.reviews.map((review) => ({
              lessonId: review.lesson_id,
              decision: review.decision,
              note: review.note,
            })),
          },
          input.confirmation_id
        )
      )
  )

  server.registerTool(
    'sign_up_learner',
    {
      title: 'Sign up a family',
      description:
        'Sign up a new family and its learners (up to 10), as Sign up learner does in the app: each ' +
        'learner goes on a plan (plan_id from list_plans) and the family gets one pending invoice for ' +
        'the cycle; no email goes to the parent. Optionally assign stages with through_stage, as in ' +
        "add_plan. Ask the member for the parent name, phone and email and each learner's name, " +
        'gender, date of birth (required, like 2018-03-01) and plan. Nationality defaults to ' +
        'Ghanaian; where they live and medical information are optional and get placeholders the ' +
        'preview lists. If a family with the same phone or email ' +
        'exists it is refused: use add_plan for learners already signed up, and pass ' +
        'different_family true only when the member confirms it is another family. ' +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        parent_name: z.string().min(1).max(120),
        parent_email: z.email().max(254),
        parent_phone: z.string().min(7).max(40),
        whatsapp: z.string().min(7).max(40).optional(),
        different_family: z.boolean().optional(),
        learners: z
          .array(
            z.object({
              first_name: z.string().min(1).max(80),
              last_name: z.string().min(1).max(80),
              gender: z.enum(['Male', 'Female']),
              date_of_birth: z.string().min(10).max(10),
              plan_id: z.string().min(1).max(60),
              through_stage: z.string().min(1).max(100).optional(),
              nationality: z.string().max(80).optional(),
              lives_in: z.string().max(200).optional(),
              medical_info: z.string().max(2000).optional(),
            })
          )
          .min(1)
          .max(10),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    async (input) =>
      reply(() =>
        signUpLearners(
          grant,
          {
            contactName: input.parent_name,
            contactEmail: input.parent_email,
            contactPhone: input.parent_phone,
            whatsapp: input.whatsapp,
            differentFamily: input.different_family,
            learners: input.learners.map((learner) => ({
              firstName: learner.first_name,
              lastName: learner.last_name,
              gender: learner.gender,
              dateOfBirth: learner.date_of_birth,
              planId: learner.plan_id,
              throughStage: learner.through_stage,
              nationality: learner.nationality,
              residentialLocation: learner.lives_in,
              medicalInfo: learner.medical_info,
            })),
          },
          input.confirmation_id
        )
      )
  )

  server.registerTool(
    'week_ahead',
    {
      title: 'Get ready for the week',
      description:
        'Everything to sort out before the coming lessons, in one call. Use it when the member asks ' +
        'to get ready for the week, what needs doing, or what is outstanding. Between from and to ' +
        '(default today and the next 6 days) it lists lessons without an approved plan; then ' +
        'learners with no plan this swim year, learners on a plan without stages, learners who owe ' +
        '(only for members who see Finance), learners who missed their latest lessons in a row, and ' +
        'families whose sign-up still has placeholder details (TBC, example.com emails, unknown ' +
        'dates of birth). Sum it up for the member with counts first, then offer to fix items one ' +
        'group at a time with add_plan, assign_stages, review_lesson_plan or update_family. ' +
        'Teachers see only their own lessons and learners.',
      inputSchema: {
        from: z.string().max(10).optional(),
        to: z.string().max(10).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (input) => reply(() => weekAhead(membership, { from: input.from, to: input.to }))
  )

  server.registerTool(
    'update_family',
    {
      title: 'Update family details',
      description:
        "Correct families' contact details and their learners' details, as Edit does in the " +
        'Sign-ups drawer, for example to replace TBC placeholders from a list the member pastes. ' +
        'Get signup and learner ids from week_ahead (familiesWithMissingDetails) or find_learners, ' +
        'and match names carefully: ask the member when a name could be more than one learner. ' +
        'Pass only the fields to change; dates of birth look like 2016-04-21. ' +
        `At most ${BULK_LIMIT} families at a time. The preview shows each field from and to, and warns ` +
        'when another family already has the phone or email. ' +
        'Call it first without confirmation_id: it changes nothing and returns a preview and a ' +
        'confirmation_id. Show the member the preview and wait for their yes in the chat, then call it ' +
        'again with the same arguments and confirmation_id to make the change.',
      inputSchema: {
        families: z
          .array(
            z.object({
              signup_id: z.number().int().positive(),
              parent_name: z.string().min(1).max(120).optional(),
              parent_email: z.string().min(3).max(254).optional(),
              parent_phone: z.string().min(7).max(40).optional(),
              whatsapp: z.string().min(7).max(40).optional(),
              learners: z
                .array(
                  z.object({
                    learner_id: z.number().int().positive(),
                    first_name: z.string().min(1).max(80).optional(),
                    last_name: z.string().min(1).max(80).optional(),
                    date_of_birth: z.string().max(10).optional(),
                    gender: z.enum(['Male', 'Female']).optional(),
                    nationality: z.string().min(1).max(80).optional(),
                    lives_in: z.string().min(1).max(200).optional(),
                    medical_info: z.string().min(1).max(2000).optional(),
                  })
                )
                .max(10)
                .optional(),
            })
          )
          .min(1)
          .max(BULK_LIMIT),
        confirmation_id: z.string().max(60).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      reply(() =>
        updateFamilies(
          grant,
          {
            families: input.families.map((family) => ({
              signupId: family.signup_id,
              contact: {
                contactName: family.parent_name,
                contactEmail: family.parent_email,
                contactPhone: family.parent_phone,
                whatsapp: family.whatsapp,
              },
              learners: (family.learners ?? []).map((learner) => ({
                learnerId: learner.learner_id,
                firstName: learner.first_name,
                lastName: learner.last_name,
                dateOfBirth: learner.date_of_birth,
                gender: learner.gender,
                nationality: learner.nationality,
                residentialLocation: learner.lives_in,
                medicalInfo: learner.medical_info,
              })),
            })),
          },
          input.confirmation_id
        )
      )
  )

  return server
}
