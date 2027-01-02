import { createHash, randomBytes } from 'node:crypto'
import { DateTime } from 'luxon'
import EnrollmentException from '#exceptions/enrollment_exception'
import AgentAction from '#models/agent_action'
import type AgentGrant from '#models/agent_grant'
import AgentPreview from '#models/agent_preview'
import Enrollment from '#models/enrollment'
import type Membership from '#models/membership'
import { AgentToolError } from '#services/agent_read_tools'
import EnrollmentStageService from '#services/enrollment_stage_service'
import { permissions } from '#start/permissions'
import { EnrollmentStatus } from '#values/enrollment_status'
import { RoleName } from '#values/role'

/** How long a preview can be confirmed for. */
export const PREVIEW_MINUTES = 10
/** The most learners one confirmation can change. */
export const BULK_LIMIT = 20

/** What the agent must do with a preview: show it and wait for the member's yes in the chat. */
export const CONFIRM_INSTRUCTION =
  'Nothing has changed yet. Show the member this preview in your own words, naming every learner ' +
  'and what will happen to them, and ask them to confirm. Only after they reply yes in the chat, ' +
  'call the same tool again with the same arguments plus confirmation_id. If they change anything, ' +
  'call the tool again without confirmation_id for a new preview.'

function requestHash(tool: string, request: unknown) {
  return createHash('sha256')
    .update(JSON.stringify([tool, request]))
    .digest('hex')
}

/** Records a preview of `request` and returns the id the agent confirms it with. */
async function issuePreview(grant: AgentGrant, tool: string, request: unknown) {
  const preview = await AgentPreview.create({
    publicId: `cf_${randomBytes(12).toString('base64url')}`,
    agentGrantId: grant.id,
    tool,
    requestHash: requestHash(tool, request),
    expiresAt: DateTime.now().plus({ minutes: PREVIEW_MINUTES }),
    usedAt: null,
  })
  return preview.publicId
}

/**
 * Uses up a confirmation. It must come from this connection, for this tool and the same request,
 * unused and unexpired. Each confirmation works once, even when two calls race.
 */
async function redeemPreview(grant: AgentGrant, tool: string, request: unknown, id: string) {
  const preview = await AgentPreview.query()
    .where('publicId', id)
    .where('agentGrantId', grant.id)
    .first()
  if (!preview || preview.tool !== tool) {
    throw new AgentToolError('That confirmation_id is not valid. Ask for a new preview.')
  }
  if (preview.requestHash !== requestHash(tool, request)) {
    throw new AgentToolError(
      'The request changed since the preview. Call again without confirmation_id for a new preview.'
    )
  }
  if (preview.usedAt) {
    throw new AgentToolError('That confirmation was already used. Nothing was changed again.')
  }
  if (preview.expiresAt < DateTime.now()) {
    throw new AgentToolError('That preview expired. Ask for a new preview and confirm again.')
  }
  const updated = await AgentPreview.query()
    .where('id', preview.id)
    .whereNull('usedAt')
    .update({ usedAt: DateTime.now().toSQL() })
  if (Number(Array.isArray(updated) ? updated[0] : updated) !== 1) {
    throw new AgentToolError('That confirmation was already used. Nothing was changed again.')
  }
}

export type AssignStagesRequest = {
  enrolmentIds: number[]
  throughStage: string
  reassign: boolean
}

type StagePlanItem = {
  enrolmentId: number
  learner: string | null
  level: string | null
  stages: string[]
  stageIds: number[]
  currentStages: string[]
  action: 'assign' | 'reassign' | 'skip'
  reason?: string
}

const normalise = (value: string) => value.trim().toLowerCase()

/**
 * Works out, for each enrolment, which stages it would get: its level's stages from the first
 * through `throughStage`, since stages are assigned in order. Learners who already have stages
 * are skipped unless an administrator asked to reassign, as on the website.
 */
async function planAssignStages(
  membership: Membership,
  request: AssignStagesRequest
): Promise<StagePlanItem[]> {
  const access = await permissions.createAccessFor(membership)
  if (!access.permissions().includes('enrolment.place')) {
    throw new AgentToolError('Your role cannot assign stages.')
  }
  const isAdmin = membership.roles.some((role) => role.name === RoleName.ADMINISTRATOR)
  const enrollments = await Enrollment.query()
    .where('schoolId', membership.schoolId)
    .whereIn('id', request.enrolmentIds)
    .preload('learner')
    .preload('level', (levelQuery) =>
      levelQuery.preload('stages', (stageQuery) => stageQuery.orderBy('position'))
    )
    .preload('enrollmentStages', (stageQuery) =>
      stageQuery.preload('levelStage').orderBy('position')
    )
  const wanted = normalise(request.throughStage)

  return request.enrolmentIds.map((enrolmentId): StagePlanItem => {
    const enrollment = enrollments.find((candidate) => candidate.id === enrolmentId)
    const base = {
      enrolmentId,
      learner: enrollment
        ? `${enrollment.learner.firstName} ${enrollment.learner.lastName}`.trim()
        : null,
      level: enrollment?.level?.name ?? null,
      stages: [] as string[],
      stageIds: [] as number[],
      currentStages: (enrollment?.enrollmentStages ?? [])
        .map((stage) => stage.levelStage?.name)
        .filter((name): name is string => Boolean(name)),
    }
    const skip = (reason: string): StagePlanItem => ({ ...base, action: 'skip', reason })
    if (!enrollment) {
      return skip('No enrolment with this id at this school.')
    }
    if (
      enrollment.status === EnrollmentStatus.WITHDRAWN ||
      enrollment.status === EnrollmentStatus.CANCELLED
    ) {
      return skip('This learner has left the school.')
    }
    const levelStages = enrollment.level?.stages ?? []
    const through = levelStages.findIndex((stage) => normalise(stage.name) === wanted)
    if (through === -1) {
      return skip(
        levelStages.length === 0
          ? `${base.level ?? 'Their level'} has no stages.`
          : `${base.level} has no stage called "${request.throughStage}". Its stages, in order: ${levelStages.map((stage) => stage.name).join(', ')}.`
      )
    }
    const chosen = levelStages.slice(0, through + 1)
    const item = {
      ...base,
      stages: chosen.map((stage) => stage.name),
      stageIds: chosen.map((stage) => stage.id),
    }
    if (base.currentStages.length === 0) {
      return { ...item, action: 'assign' }
    }
    const sameStages =
      enrollment.enrollmentStages.length === chosen.length &&
      chosen.every((stage) =>
        enrollment.enrollmentStages.some((row) => row.levelStageId === stage.id)
      )
    if (sameStages) {
      return { ...item, action: 'skip', reason: 'Already has exactly these stages.' }
    }
    if (!request.reassign) {
      return {
        ...item,
        action: 'skip',
        reason: isAdmin
          ? 'Already has stages, which are assigned once. Ask the member whether to reassign them.'
          : 'Already has stages, and only an administrator can reassign them.',
      }
    }
    if (!isAdmin) {
      return { ...item, action: 'skip', reason: 'Only an administrator can reassign stages.' }
    }
    return { ...item, action: 'reassign' }
  })
}

function describe(item: StagePlanItem) {
  return {
    enrolmentId: item.enrolmentId,
    learner: item.learner,
    level: item.level,
    stages: item.stages,
    currentStages: item.currentStages,
    action: item.action,
    ...(item.reason ? { reason: item.reason } : {}),
  }
}

/**
 * assign_stages: without a confirmation id it returns a preview and a confirmation id; with one it
 * assigns the stages it previewed, as Assign stages does on the Enrolment page, and logs it.
 */
export async function assignStages(
  grant: AgentGrant,
  request: AssignStagesRequest,
  confirmationId?: string
) {
  const membership = grant.membership
  const ids = [...new Set(request.enrolmentIds)]
  if (ids.length > BULK_LIMIT) {
    throw new AgentToolError(`Assign stages for at most ${BULK_LIMIT} learners at a time.`)
  }
  const normalised = {
    enrolmentIds: ids.toSorted((a, b) => a - b),
    throughStage: normalise(request.throughStage),
    reassign: request.reassign,
  }

  if (!confirmationId) {
    const plan = await planAssignStages(membership, { ...request, enrolmentIds: ids })
    const changes = plan.filter((item) => item.action !== 'skip').map(describe)
    const skipped = plan.filter((item) => item.action === 'skip').map(describe)
    if (changes.length === 0) {
      return { preview: true, changes, skipped, note: 'Nothing to change, so no confirmation.' }
    }
    return {
      preview: true,
      confirmationId: await issuePreview(grant, 'assign_stages', normalised),
      expiresInMinutes: PREVIEW_MINUTES,
      changes,
      skipped,
      instruction: CONFIRM_INSTRUCTION,
    }
  }

  await redeemPreview(grant, 'assign_stages', normalised, confirmationId)
  // Plan again: something may have changed on the website since the preview.
  const plan = await planAssignStages(membership, { ...request, enrolmentIds: ids })
  const service = new EnrollmentStageService()
  const done: ReturnType<typeof describe>[] = []
  const skipped: ReturnType<typeof describe>[] = []
  for (const item of plan) {
    if (item.action === 'skip') {
      skipped.push(describe(item))
      continue
    }
    try {
      await service.assignStages(membership.school, {
        enrollmentId: item.enrolmentId,
        levelStageIds: item.stageIds,
      })
      done.push(describe(item))
    } catch (error) {
      if (!(error instanceof EnrollmentException)) throw error
      skipped.push({ ...describe(item), action: 'skip', reason: error.message })
    }
  }
  if (done.length > 0) {
    await AgentAction.create({
      agentGrantId: grant.id,
      membershipId: membership.id,
      tool: 'assign_stages',
      summary: `${done.some((item) => item.action === 'reassign') ? 'Assigned or reassigned' : 'Assigned'} stages: ${done
        .map((item) => `${item.learner} → ${item.stages.join(', ')}`)
        .join('; ')}`,
    })
  }
  return { done, skipped }
}
