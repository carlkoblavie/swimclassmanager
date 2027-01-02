import { createHash, randomBytes } from 'node:crypto'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import CustomerPurchaseException from '#exceptions/customer_purchase_exception'
import EnrollmentException from '#exceptions/enrollment_exception'
import LessonPlanException from '#exceptions/lesson_plan_exception'
import AgentAction from '#models/agent_action'
import type AgentGrant from '#models/agent_grant'
import AgentPreview from '#models/agent_preview'
import Enrollment from '#models/enrollment'
import ClassLesson from '#models/class_lesson'
import Learner from '#models/learner'
import type LevelStage from '#models/level_stage'
import Program from '#models/program'
import Signup from '#models/signup'
import type Membership from '#models/membership'
import { AgentToolError } from '#services/agent_read_tools'
import CustomerPurchaseService from '#services/customer_purchase_service'
import EnrollmentPauseService from '#services/enrollment_pause_service'
import EnrollmentStageService from '#services/enrollment_stage_service'
import LearnerEnrolmentService from '#services/learner_enrolment_service'
import FinanceService, { formatMoney } from '#services/finance_service'
import PlanCatalogLookup from '#services/plan_catalog_lookup'
import LessonPlanReviewService, { isTaught } from '#services/lesson_plan_review_service'
import { LessonPlanStatus } from '#values/lesson_plan_status'
import { initializeCustomerPurchaseValidator } from '#validators/customer_purchase'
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

/** The plans the website sells and the cycle Add plan would bill, for list_plans. */
export async function listPlans(membership: Membership) {
  const school = membership.school
  const [entries, cycle] = await Promise.all([
    new PlanCatalogLookup().sellableEntries(school),
    planCycleOrNull(school),
  ])
  const programs = await Program.query().whereIn('id', [
    ...new Set(entries.map((entry) => entry.level.programId)),
  ])
  return {
    billsFor: cycle ? `${cycle.term.name}, ${cycle.swimYear.name}` : null,
    plans: entries.map((entry) => ({
      planId: entry.publicId,
      plan: entry.plan.name,
      level: entry.level.name,
      program: programs.find((program) => program.id === entry.level.programId)?.name ?? null,
      price: formatMoney(entry.fee),
      lessonsPerCycle: entry.lessonsPerCycle,
      stages: (entry.level.stages ?? []).map((stage) => stage.name),
    })),
  }
}

async function planCycleOrNull(school: Membership['school']) {
  try {
    const purchases = await app.container.make(CustomerPurchaseService)
    return await purchases.planCycle(school)
  } catch (error) {
    if (error instanceof CustomerPurchaseException) return null
    throw error
  }
}

export type AddPlanRequest = {
  learners: Array<{ learnerId: number; planId: string; throughStage?: string }>
}

type PlanItem = {
  learnerId: number
  learner: string | null
  signupId: number | null
  family: string | null
  planId: string
  plan: string | null
  level: string | null
  price: string | null
  fee: number
  renewal: boolean
  stages: string[]
  stageIds: number[]
  warnings: string[]
  action: 'add' | 'skip'
  reason?: string
}

/**
 * Works out what add_plan would do for each learner, with the website's Add plan rules: the
 * plan must be on sale, a learner gets one plan per cycle, a returning learner renews on their
 * own level, and withdrawn learners need Undo offboarding first. Stages, when asked for, run
 * from the level's first through the named one, and only for learners without stages yet.
 */
async function planAddPlans(membership: Membership, request: AddPlanRequest) {
  const access = await permissions.createAccessFor(membership)
  if (!access.permissions().includes('signup.view')) {
    throw new AgentToolError('Your role cannot add plans.')
  }
  const school = membership.school
  const cycle = await planCycleOrNull(school)
  if (!cycle) {
    throw new AgentToolError('There is no cycle left this swim year to bill a plan for.')
  }
  const learnerIds = request.learners.map((item) => item.learnerId)
  const [entries, learners] = await Promise.all([
    new PlanCatalogLookup().resolve(
      school,
      request.learners.map((item) => item.planId)
    ),
    Learner.query()
      .whereIn('id', learnerIds)
      .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', school.id))
      .preload('signup', (signupQuery) => signupQuery.preload('learners'))
      .preload('enrollments', (enrollmentQuery) =>
        enrollmentQuery
          .where('swimYearId', cycle.swimYear.id)
          .whereNot('status', EnrollmentStatus.CANCELLED)
          .preload('level')
          .preload('termPayments')
          .preload('enrollmentStages')
      ),
  ])
  // What each family still owes from earlier cycles, as a warning in the preview.
  const familyLearnerIds = [
    ...new Set(learners.flatMap((learner) => learner.signup.learners.map((other) => other.id))),
  ]
  const lines = familyLearnerIds.length
    ? await new FinanceService().learnerLines(school.id, familyLearnerIds)
    : []

  const items = request.learners.map((asked): PlanItem => {
    const learner = learners.find((candidate) => candidate.id === asked.learnerId)
    const entry = entries.get(asked.planId)
    const base: PlanItem = {
      learnerId: asked.learnerId,
      learner: learner ? `${learner.firstName} ${learner.lastName}`.trim() : null,
      signupId: learner?.signupId ?? null,
      family: learner?.signup.contactName ?? null,
      planId: asked.planId,
      plan: entry?.plan.name ?? null,
      level: entry?.level.name ?? null,
      price: entry ? formatMoney(entry.fee) : null,
      fee: entry?.fee ?? 0,
      renewal: false,
      stages: [],
      stageIds: [],
      warnings: [],
      action: 'add',
    }
    const skip = (reason: string): PlanItem => ({ ...base, action: 'skip', reason })
    if (!learner) return skip('No learner with this id at this school.')
    if (!entry) return skip('No plan on sale with this id. Use list_plans for the plans on sale.')
    if (learner.offboardedAt) {
      return skip('This learner has withdrawn. Undo offboarding on the website first.')
    }
    const enrollment = learner.enrollments[0]
    if (enrollment?.termPayments.some((payment) => payment.termId === cycle.term.id)) {
      return skip(`Already has a plan for ${cycle.term.name}.`)
    }
    if (enrollment && enrollment.levelId !== entry.level.id) {
      return skip(
        `Is on ${enrollment.level.name}, so renew them on a ${enrollment.level.name} plan.`
      )
    }
    const item = { ...base, renewal: Boolean(enrollment) }
    if (asked.throughStage) {
      const stages = entry.level.stages ?? []
      const through = stages.findIndex(
        (stage) => normalise(stage.name) === normalise(asked.throughStage!)
      )
      if (through === -1) {
        return skip(
          `${entry.level.name} has no stage called "${asked.throughStage}". Its stages, in order: ${stages.map((stage) => stage.name).join(', ') || 'none'}.`
        )
      }
      if (enrollment && enrollment.enrollmentStages.length > 0) {
        item.warnings.push('Already has stages, so they stay as they are.')
      } else {
        item.stages = stages.slice(0, through + 1).map((stage) => stage.name)
        item.stageIds = stages.slice(0, through + 1).map((stage) => stage.id)
      }
    }
    const earlier = lines
      .filter(
        (line) =>
          line.signupId === learner.signupId && line.termId !== cycle.term.id && line.balance > 0
      )
      .reduce((total, line) => total + line.balance, 0)
    if (earlier > 0) {
      item.warnings.push(`The family still owes ${formatMoney(earlier)} from earlier cycles.`)
    }
    return item
  })
  return { cycle, items }
}

function describePlan(item: PlanItem) {
  return {
    learnerId: item.learnerId,
    learner: item.learner,
    family: item.family,
    plan: item.plan,
    level: item.level,
    price: item.price,
    ...(item.renewal ? { renewal: true } : {}),
    ...(item.stages.length ? { stages: item.stages } : {}),
    ...(item.warnings.length ? { warnings: [...new Set(item.warnings)] } : {}),
    ...(item.reason ? { reason: item.reason } : {}),
  }
}

/**
 * add_plan: puts learners on plans, which sets their level and bills their family on its invoice
 * for the cycle, as Add plan does in the Sign-ups drawer, then assigns any stages asked for. No
 * invoice is emailed. Previews first, like assign_stages.
 */
export async function addPlans(
  grant: AgentGrant,
  request: AddPlanRequest,
  confirmationId?: string
) {
  const membership = grant.membership
  const byLearner = new Map(request.learners.map((item) => [item.learnerId, item]))
  if (byLearner.size !== request.learners.length) {
    throw new AgentToolError('Each learner can appear only once.')
  }
  if (byLearner.size > BULK_LIMIT) {
    throw new AgentToolError(`Add plans for at most ${BULK_LIMIT} learners at a time.`)
  }
  const normalised = request.learners
    .map((item) => [item.learnerId, item.planId, normalise(item.throughStage ?? '')])
    .toSorted((a, b) => Number(a[0]) - Number(b[0]))

  if (!confirmationId) {
    const { cycle, items } = await planAddPlans(membership, request)
    const changes = items.filter((item) => item.action === 'add')
    const totals = new Map<string, number>()
    for (const item of changes) {
      const key = item.family ?? 'Unknown family'
      totals.set(key, (totals.get(key) ?? 0) + item.fee)
    }
    const preview = {
      preview: true,
      cycle: `${cycle.term.name}, ${cycle.swimYear.name}`,
      changes: changes.map(describePlan),
      skipped: items.filter((item) => item.action === 'skip').map(describePlan),
      familyTotals: [...totals].map(([family, total]) => ({ family, adds: formatMoney(total) })),
      billing:
        "Each family's plans join its open invoice for this cycle if it hasn't been sent, else a new invoice. No email goes to parents.",
    }
    if (changes.length === 0) {
      return { ...preview, note: 'Nothing to change, so no confirmation.' }
    }
    return {
      ...preview,
      confirmationId: await issuePreview(grant, 'add_plan', normalised),
      expiresInMinutes: PREVIEW_MINUTES,
      instruction: CONFIRM_INSTRUCTION,
    }
  }

  await redeemPreview(grant, 'add_plan', normalised, confirmationId)
  // Plan again: something may have changed on the website since the preview.
  const { cycle, items } = await planAddPlans(membership, request)
  const purchases = await app.container.make(CustomerPurchaseService)
  const stagesService = new EnrollmentStageService()
  const done: ReturnType<typeof describePlan>[] = []
  const skipped = items.filter((item) => item.action === 'skip').map(describePlan)
  const families = new Map<number, PlanItem[]>()
  for (const item of items.filter((candidate) => candidate.action === 'add')) {
    families.set(item.signupId!, [...(families.get(item.signupId!) ?? []), item])
  }
  for (const [signupId, familyItems] of families) {
    try {
      await purchases.addPlans(
        membership.school,
        signupId,
        familyItems.map((item) => ({ learnerId: item.learnerId, planPublicId: item.planId }))
      )
    } catch (error) {
      if (!(error instanceof CustomerPurchaseException)) throw error
      skipped.push(...familyItems.map((item) => ({ ...describePlan(item), reason: error.message })))
      continue
    }
    for (const item of familyItems) {
      if (item.stageIds.length > 0) {
        const enrollment = await Enrollment.query()
          .where('learnerId', item.learnerId)
          .where('swimYearId', cycle.swimYear.id)
          .whereNot('status', EnrollmentStatus.CANCELLED)
          .firstOrFail()
        try {
          await stagesService.assignStages(membership.school, {
            enrollmentId: enrollment.id,
            levelStageIds: item.stageIds,
          })
        } catch (error) {
          if (!(error instanceof EnrollmentException)) throw error
          item.warnings.push(`Plan added, but stages were not assigned: ${error.message}`)
          item.stages = []
        }
      }
      done.push(describePlan(item))
    }
  }
  if (done.length > 0) {
    await AgentAction.create({
      agentGrantId: grant.id,
      membershipId: membership.id,
      tool: 'add_plan',
      summary: `Added ${cycle.term.name} plans: ${done
        .map(
          (item) =>
            `${item.learner} → ${item.level} · ${item.plan} (${item.price})${item.stages ? `, stages ${item.stages.join(', ')}` : ''}`
        )
        .join('; ')}`,
    })
  }
  return { done, skipped }
}

/** One learner in a batch change: what the preview shows, why it's skipped, or how to run it. */
type BatchItem = {
  view: { learner?: string | null; lesson?: string } & Record<string, unknown>
  skip?: string
  run: () => Promise<void>
}

/**
 * The preview-then-confirm flow for tools that change learners one at a time. Without a
 * confirmation id it returns the preview; with one it plans again (the website may have
 * changed things since), runs what is still allowed, and writes one action log line.
 */
async function confirmedBatch(options: {
  grant: AgentGrant
  tool: string
  request: unknown
  confirmationId?: string
  plan: () => Promise<BatchItem[]>
  verb: string
  previewNote: string
  logLine?: (view: BatchItem['view']) => string
}) {
  const { grant, tool, request, confirmationId, plan, verb } = options
  if (!confirmationId) {
    const items = await plan()
    const changes = items.filter((item) => !item.skip).map((item) => item.view)
    const skipped = items
      .filter((item) => item.skip)
      .map((item) => ({ ...item.view, reason: item.skip }))
    const preview = { preview: true, changes, skipped, whatHappens: options.previewNote }
    if (changes.length === 0) {
      return { ...preview, note: 'Nothing to change, so no confirmation.' }
    }
    return {
      ...preview,
      confirmationId: await issuePreview(grant, tool, request),
      expiresInMinutes: PREVIEW_MINUTES,
      instruction: CONFIRM_INSTRUCTION,
    }
  }

  await redeemPreview(grant, tool, request, confirmationId)
  const done: BatchItem['view'][] = []
  const skipped: Array<BatchItem['view'] & { reason: string }> = []
  for (const item of await plan()) {
    if (item.skip) {
      skipped.push({ ...item.view, reason: item.skip })
      continue
    }
    try {
      await item.run()
      done.push(item.view)
    } catch (error) {
      if (!(error instanceof EnrollmentException || error instanceof LessonPlanException)) {
        throw error
      }
      skipped.push({ ...item.view, reason: error.message })
    }
  }
  if (done.length > 0) {
    await AgentAction.create({
      agentGrantId: grant.id,
      membershipId: grant.membership.id,
      tool,
      summary: `${verb}: ${done.map(options.logLine ?? ((item) => item.learner)).join('; ')}`,
    })
  }
  return { done, skipped }
}

async function requirePermission(
  membership: Membership,
  key: 'enrolment.pause' | 'learner.offboard' | 'lesson.review',
  message: string
) {
  const access = await permissions.createAccessFor(membership)
  if (!access.permissions().includes(key)) {
    throw new AgentToolError(message)
  }
}

function uniqueIds(ids: number[], what: string) {
  const unique = [...new Set(ids)]
  if (unique.length > BULK_LIMIT) {
    throw new AgentToolError(`${what} at most ${BULK_LIMIT} learners at a time.`)
  }
  return unique.toSorted((a, b) => a - b)
}

/** The school's enrolments with these ids, with what a pause or resume preview names. */
function enrolmentsForPause(schoolId: number, ids: number[]) {
  return Enrollment.query()
    .where('schoolId', schoolId)
    .whereIn('id', ids)
    .preload('learner')
    .preload('level')
    .preload('enrollmentStages', (stageQuery) =>
      stageQuery.preload('levelStage').orderBy('position')
    )
}

function pauseView(enrolmentId: number, enrollment: Enrollment | undefined) {
  return {
    enrolmentId,
    learner: enrollment
      ? `${enrollment.learner.firstName} ${enrollment.learner.lastName}`.trim()
      : null,
    level: enrollment?.level?.name ?? null,
    stages: (enrollment?.enrollmentStages ?? [])
      .map((stage) => stage.levelStage?.name)
      .filter(Boolean),
  }
}

export type PauseRequest = { enrolmentIds: number[]; reason?: string; resumeOn?: string }

/** pause_learner: pauses enrolments as Pause does on the Enrolment page (admins only). */
export async function pauseLearners(
  grant: AgentGrant,
  request: PauseRequest,
  confirmationId?: string
) {
  const membership = grant.membership
  await requirePermission(
    membership,
    'enrolment.pause',
    'Only an administrator can pause learners.'
  )
  const ids = uniqueIds(request.enrolmentIds, 'Pause')
  const reason = request.reason?.trim() || null
  const resumeOn = request.resumeOn ? DateTime.fromISO(request.resumeOn) : null
  if (resumeOn && (!resumeOn.isValid || resumeOn < DateTime.now().startOf('day'))) {
    throw new AgentToolError('resume_on must be a date from today onwards, like 2027-02-15.')
  }
  const service = new EnrollmentPauseService()
  return confirmedBatch({
    grant,
    tool: 'pause_learner',
    request: { ids, reason, resumeOn: resumeOn?.toISODate() ?? null },
    confirmationId,
    verb: `Paused${reason ? ` (${reason})` : ''}${resumeOn ? ` until ${resumeOn.toFormat('d LLL yyyy')}` : ''}`,
    previewNote:
      'Paused learners leave registers, class rosters and the Dashboard, and no attendance ' +
      'alerts are raised for them. They keep their plan, stages, credits and anything they owe. ' +
      `${resumeOn ? `The return date, ${resumeOn.toFormat('d LLL yyyy')}, is a reminder only: ` : ''}` +
      'nobody is resumed automatically, and credits still expire at the end of the swim year.',
    plan: async () => {
      const enrollments = await enrolmentsForPause(membership.schoolId, ids)
      return ids.map((id): BatchItem => {
        const enrollment = enrollments.find((candidate) => candidate.id === id)
        const view = pauseView(id, enrollment)
        const run = async () => {
          await service.pause(membership.schoolId, {
            enrollmentId: id,
            reason,
            resumeOn: resumeOn?.toISODate() ?? null,
          })
        }
        if (!enrollment) return { view, run, skip: 'No enrolment with this id at this school.' }
        if (
          enrollment.status !== EnrollmentStatus.ACTIVE &&
          enrollment.status !== EnrollmentStatus.PENDING
        ) {
          return { view, run, skip: `Not enrolled (${enrollment.status}).` }
        }
        if (enrollment.pausedAt) return { view, run, skip: 'Already paused.' }
        return { view, run }
      })
    },
  })
}

/** resume_learner: brings paused learners back onto registers and the Dashboard. */
export async function resumeLearners(
  grant: AgentGrant,
  request: { enrolmentIds: number[] },
  confirmationId?: string
) {
  const membership = grant.membership
  await requirePermission(
    membership,
    'enrolment.pause',
    'Only an administrator can resume learners.'
  )
  const ids = uniqueIds(request.enrolmentIds, 'Resume')
  const service = new EnrollmentPauseService()
  return confirmedBatch({
    grant,
    tool: 'resume_learner',
    request: { ids },
    confirmationId,
    verb: 'Resumed',
    previewNote:
      'Resumed learners go back on their registers, class rosters and the Dashboard, with the ' +
      'plan, stages and credits they had.',
    plan: async () => {
      const enrollments = await enrolmentsForPause(membership.schoolId, ids)
      return ids.map((id): BatchItem => {
        const enrollment = enrollments.find((candidate) => candidate.id === id)
        const view = {
          ...pauseView(id, enrollment),
          pausedSince: enrollment?.pausedAt?.toFormat('d LLL yyyy') ?? null,
          ...(enrollment?.pauseReason ? { pauseReason: enrollment.pauseReason } : {}),
        }
        const run = async () => {
          await service.resume(membership.schoolId, id)
        }
        if (!enrollment) return { view, run, skip: 'No enrolment with this id at this school.' }
        if (!enrollment.pausedAt) return { view, run, skip: 'Not paused.' }
        return { view, run }
      })
    },
  })
}

/**
 * withdraw_learner: offboards learners leaving the school, as Withdraw learner does on the
 * website (admins only). Their debt stays on Finance, and Undo offboarding reverses it.
 */
export async function withdrawLearners(
  grant: AgentGrant,
  request: { learnerIds: number[]; reason?: string },
  confirmationId?: string
) {
  const membership = grant.membership
  await requirePermission(
    membership,
    'learner.offboard',
    'Only an administrator can withdraw learners.'
  )
  const ids = uniqueIds(request.learnerIds, 'Withdraw')
  const reason = request.reason?.trim() || null
  const service = new LearnerEnrolmentService()
  return confirmedBatch({
    grant,
    tool: 'withdraw_learner',
    request: { ids, reason },
    confirmationId,
    verb: `Withdrew${reason ? ` (${reason})` : ''}`,
    previewNote:
      'Withdrawn learners leave every class list, register and the Dashboard, and come off ' +
      'their lessons from today on. Past lessons, attendance and notes stay. Anything they owe ' +
      "stays owed and shows under Finance's Withdrawn filter. When nobody else on the family's " +
      'sign-up is staying, the sign-up closes. Undo offboarding on the website reverses it.',
    plan: async () => {
      const learners = await Learner.query()
        .whereIn('id', ids)
        .whereHas('signup', (signupQuery) => signupQuery.where('schoolId', membership.schoolId))
        .preload('signup', (signupQuery) => signupQuery.preload('learners'))
        .preload('enrollments', (enrollmentQuery) =>
          enrollmentQuery
            .whereIn('status', [EnrollmentStatus.ACTIVE, EnrollmentStatus.PENDING])
            .preload('level')
            .preload('lessons', (lessonQuery) =>
              lessonQuery.where('date', '>=', DateTime.now().toISODate()!)
            )
        )
      const lines = learners.length
        ? await new FinanceService().learnerLines(
            membership.schoolId,
            learners.map((learner) => learner.id)
          )
        : []
      return ids.map((id): BatchItem => {
        const learner = learners.find((candidate) => candidate.id === id)
        const owes = lines
          .filter((line) => line.learnerId === id)
          .reduce((total, line) => total + line.balance, 0)
        const familyStaying = learner?.signup.learners.filter(
          (other) => !other.offboardedAt && !ids.includes(other.id)
        )
        const view = {
          learnerId: id,
          learner: learner ? `${learner.firstName} ${learner.lastName}`.trim() : null,
          family: learner?.signup.contactName ?? null,
          levels: (learner?.enrollments ?? []).map((enrollment) => enrollment.level?.name),
          upcomingLessonsRemoved: (learner?.enrollments ?? []).reduce(
            (total, enrollment) => total + enrollment.lessons.length,
            0
          ),
          stillOwes: formatMoney(owes),
          ...(familyStaying?.length === 0 ? { familySignupCloses: true } : {}),
        }
        const run = async () => {
          await service.offboard(membership.schoolId, id, reason)
        }
        if (!learner) return { view, run, skip: 'No learner with this id at this school.' }
        if (learner.offboardedAt) return { view, run, skip: 'Already withdrawn.' }
        return { view, run }
      })
    },
  })
}

export type ReviewRequest = {
  reviews: Array<{ lessonId: number; decision: 'approve' | 'send_back'; note?: string }>
}

/**
 * review_lesson_plan: approves lesson plans or sends them back to their instructor with a note,
 * as Review plan does on the Dashboard (head coaches and administrators). Each decision goes in
 * the plan's review log.
 */
export async function reviewLessonPlans(
  grant: AgentGrant,
  request: ReviewRequest,
  confirmationId?: string
) {
  const membership = grant.membership
  await requirePermission(
    membership,
    'lesson.review',
    'Only a head coach or administrator can review lesson plans.'
  )
  const ids = request.reviews.map((review) => review.lessonId)
  if (new Set(ids).size !== ids.length) {
    throw new AgentToolError('Each lesson can appear only once.')
  }
  if (ids.length > BULK_LIMIT) {
    throw new AgentToolError(`Review at most ${BULK_LIMIT} lesson plans at a time.`)
  }
  const reviews = request.reviews
    .map((review) => ({
      lessonId: review.lessonId,
      decision: review.decision,
      note: review.note?.trim() || null,
    }))
    .toSorted((a, b) => a.lessonId - b.lessonId)
  const service = new LessonPlanReviewService()
  const userId = membership.userId

  return confirmedBatch({
    grant,
    tool: 'review_lesson_plan',
    request: reviews,
    confirmationId,
    verb: 'Reviewed lesson plans',
    previewNote:
      'Approving a plan lets it be printed and marks it approved for its instructor. Sending a ' +
      'plan back returns it to its instructor as a draft, with the note shown on their lesson. ' +
      "Each decision goes in the plan's review log. No email is sent.",
    logLine: (view) =>
      `${view.decision === 'approve' ? 'approved' : 'sent back'} ${view.lesson}${view.note ? ` ("${view.note}")` : ''}`,
    plan: async () => {
      const lessons = await ClassLesson.query()
        .whereIn('id', ids)
        .whereHas('swimmingClass', (classQuery) =>
          classQuery.where('schoolId', membership.schoolId)
        )
        .preload('swimmingClass', (classQuery) => classQuery.preload('levelStage'))
        .preload('planSubmittedBy', (memberQuery) => memberQuery.preload('user'))
        .preload('lessonActivities')
      return reviews.map((review): BatchItem => {
        const lesson = lessons.find((candidate) => candidate.id === review.lessonId)
        const view = {
          lessonId: review.lessonId,
          lesson: lesson
            ? `${[lesson.swimmingClass.name, lesson.swimmingClass.levelStage?.name].filter(Boolean).join(' · ')}, ${lesson.date.toFormat('ccc d LLL')}`
            : `lesson ${review.lessonId}`,
          decision: review.decision,
          ...(review.note ? { note: review.note } : {}),
          submittedBy:
            lesson?.planSubmittedBy?.user?.fullName ?? lesson?.planSubmittedBy?.user?.email ?? null,
          activities: lesson?.lessonActivities.length ?? 0,
          ...(lesson &&
          lesson.planStatus === LessonPlanStatus.DRAFT &&
          review.decision === 'approve'
            ? { warning: 'Its instructor has not submitted this plan for review yet.' }
            : {}),
        }
        const run = async () => {
          if (review.decision === 'approve') {
            await service.approve(membership.schoolId, userId, review.lessonId)
          } else {
            await service.sendBack(membership.schoolId, userId, review.lessonId, review.note)
          }
        }
        if (!lesson) return { view, run, skip: 'No lesson with this id at this school.' }
        if (isTaught(lesson)) return { view, run, skip: 'This lesson has already been taught.' }
        if (lesson.lessonActivities.length === 0) {
          return { view, run, skip: 'Nothing is planned for this lesson yet.' }
        }
        if (review.decision === 'approve' && lesson.planStatus === LessonPlanStatus.APPROVED) {
          return { view, run, skip: 'Already approved.' }
        }
        if (review.decision === 'send_back' && lesson.planStatus === LessonPlanStatus.DRAFT) {
          return { view, run, skip: 'Already a draft with its instructor.' }
        }
        return { view, run }
      })
    },
  })
}

const NOT_GIVEN = 'Not given'
const DEFAULT_NATIONALITY = 'Ghanaian'
/** A date of birth the app shows as "Age unknown". */
const UNKNOWN_BIRTH = '1900-01-01'

export type SignUpRequest = {
  contactName: string
  contactEmail: string
  contactPhone: string
  whatsapp?: string
  differentFamily?: boolean
  learners: Array<{
    firstName: string
    lastName: string
    gender: 'Male' | 'Female'
    dateOfBirth?: string
    planId: string
    throughStage?: string
    nationality?: string
    residentialLocation?: string
    medicalInfo?: string
  }>
}

/**
 * sign_up_learner: registers a family and its learners from the chat, running the same
 * registration as Sign up learner in the app, so each learner is put on a plan and the family
 * gets a pending invoice (not emailed). Stages can be assigned in the same step. Missing
 * optional details get placeholders the preview lists.
 */
export async function signUpLearners(
  grant: AgentGrant,
  request: SignUpRequest,
  confirmationId?: string
) {
  const membership = grant.membership
  const school = membership.school
  const access = await permissions.createAccessFor(membership)
  if (!access.permissions().includes('signup.view')) {
    throw new AgentToolError('Your role cannot sign up learners.')
  }
  if (request.learners.length === 0 || request.learners.length > 10) {
    throw new AgentToolError('Sign up between 1 and 10 learners per family.')
  }
  const cycle = await planCycleOrNull(school)
  if (!cycle) {
    throw new AgentToolError('There is no cycle left this swim year to sign learners up for.')
  }

  const placeholders: string[] = []
  const learners = request.learners.map((learner) => {
    const name = `${learner.firstName.trim()} ${learner.lastName.trim()}`
    let dateOfBirth = learner.dateOfBirth?.trim() || UNKNOWN_BIRTH
    if (dateOfBirth !== UNKNOWN_BIRTH) {
      const born = DateTime.fromISO(dateOfBirth)
      if (!born.isValid || born > DateTime.now()) {
        throw new AgentToolError(`${name}'s date of birth must be a past date like 2018-03-01.`)
      }
      dateOfBirth = born.toISODate()!
    } else {
      placeholders.push(`${name}: date of birth (shows as Age unknown)`)
    }
    const filled = (value: string | undefined, label: string) => {
      if (value?.trim()) return value.trim()
      placeholders.push(`${name}: ${label}`)
      return NOT_GIVEN
    }
    return {
      name,
      firstName: learner.firstName.trim(),
      lastName: learner.lastName.trim(),
      gender: learner.gender,
      dateOfBirth,
      planId: learner.planId,
      throughStage: learner.throughStage?.trim() || null,
      // Nearly every learner is Ghanaian, so that's the default rather than a placeholder.
      nationality: learner.nationality?.trim() || DEFAULT_NATIONALITY,
      residentialLocation: filled(learner.residentialLocation, 'where they live'),
      medicalInfo: filled(learner.medicalInfo, 'medical information'),
    }
  })
  const whatsapp = request.whatsapp?.trim() || request.contactPhone.trim()
  const contact = {
    contactName: request.contactName.trim(),
    contactEmail: request.contactEmail.trim().toLowerCase(),
    contactPhone: request.contactPhone.trim(),
    whatsapp,
  }

  // Each learner's plan and, when asked for, stages from the level's first through the named one.
  const entries = await new PlanCatalogLookup().resolve(
    school,
    learners.map((learner) => learner.planId)
  )
  const planned = learners.map((learner) => {
    const entry = entries.get(learner.planId)
    if (!entry) {
      throw new AgentToolError(
        `No plan on sale with id ${learner.planId} for ${learner.name}. Use list_plans.`
      )
    }
    const stages: LevelStage[] = entry.level.stages ?? []
    let chosen: LevelStage[] = []
    if (learner.throughStage) {
      const through = stages.findIndex(
        (stage) => normalise(stage.name) === normalise(learner.throughStage!)
      )
      if (through === -1) {
        throw new AgentToolError(
          `${entry.level.name} has no stage called "${learner.throughStage}". Its stages, in order: ${stages.map((stage) => stage.name).join(', ') || 'none'}.`
        )
      }
      chosen = stages.slice(0, through + 1)
    }
    return { ...learner, entry, stages: chosen }
  })

  // The same family signing up twice is the usual mistake; a matching phone or email stops it.
  const key = phoneDigits(contact.contactPhone)
  const signups = await Signup.query().where('schoolId', school.id).preload('learners')
  const existing = signups.filter(
    (signup) =>
      signup.contactEmail.toLowerCase() === contact.contactEmail ||
      (key.length >= 7 &&
        [signup.contactPhone, signup.whatsapp].some((phone) => phoneDigits(phone) === key))
  )
  if (existing.length > 0 && !request.differentFamily) {
    throw new AgentToolError(
      `A family with this phone or email is already signed up: ${existing
        .map(
          (signup) =>
            `${signup.contactName} (sign-up ${signup.id}; ${signup.learners.map((learner) => `${learner.firstName} ${learner.lastName}`).join(', ') || 'no learners'})`
        )
        .join('; ')}. Use add_plan for learners already on it. Only if the member says this is a ` +
        'different family, call again with different_family true.'
    )
  }

  const normalised = {
    ...contact,
    learners: planned.map((learner) => [
      learner.firstName,
      learner.lastName,
      learner.gender,
      learner.dateOfBirth,
      learner.planId,
      learner.stages.map((stage) => stage.id),
      learner.nationality,
      learner.residentialLocation,
      learner.medicalInfo,
    ]),
  }
  const total = planned.reduce((sum, learner) => sum + learner.entry.fee, 0)
  const view = {
    family: {
      parent: contact.contactName,
      phone: contact.contactPhone,
      email: contact.contactEmail,
      whatsapp,
    },
    learners: planned.map((learner) => ({
      name: learner.name,
      gender: learner.gender,
      age:
        learner.dateOfBirth === UNKNOWN_BIRTH
          ? 'Age unknown'
          : Math.floor(DateTime.now().diff(DateTime.fromISO(learner.dateOfBirth), 'years').years),
      plan: learner.entry.plan.name,
      level: learner.entry.level.name,
      price: formatMoney(learner.entry.fee),
      ...(learner.stages.length ? { stages: learner.stages.map((stage) => stage.name) } : {}),
    })),
    cycle: `${cycle.term.name}, ${cycle.swimYear.name}`,
    invoiceTotal: formatMoney(total),
    ...(placeholders.length ? { placeholders } : {}),
    ...(existing.length
      ? {
          warning:
            'Another family has the same phone or email; the member said this is a different family.',
        }
      : {}),
  }

  if (!confirmationId) {
    return {
      preview: true,
      ...view,
      whatHappens:
        'The family is signed up as on the website, with each learner on their plan and one ' +
        'pending invoice for this cycle. No email goes to the parent. Placeholders can be ' +
        'corrected later with Edit in the Sign-ups drawer.',
      confirmationId: await issuePreview(grant, 'sign_up_learner', normalised),
      expiresInMinutes: PREVIEW_MINUTES,
      instruction: CONFIRM_INSTRUCTION,
    }
  }

  await redeemPreview(grant, 'sign_up_learner', normalised, confirmationId)
  const payload = await initializeCustomerPurchaseValidator.validate({
    intent: 'registration',
    ...contact,
    learners: planned.map((learner) => ({
      firstName: learner.firstName,
      lastName: learner.lastName,
      dateOfBirth: learner.dateOfBirth,
      gender: learner.gender,
      nationality: learner.nationality,
      residentialLocation: learner.residentialLocation,
      medicalInfo: learner.medicalInfo,
      planPublicId: learner.entry.plan.publicId,
    })),
  })
  const purchases = await app.container.make(CustomerPurchaseService)
  let signup: Signup
  try {
    signup = await purchases.captureRegistration(school, payload)
  } catch (error) {
    if (error instanceof CustomerPurchaseException) throw new AgentToolError(error.message)
    throw error
  }

  const warnings: string[] = []
  const stagesService = new EnrollmentStageService()
  for (const learner of planned.filter((candidate) => candidate.stages.length > 0)) {
    const created = signup.learners.find(
      (candidate) =>
        candidate.firstName === learner.firstName && candidate.lastName === learner.lastName
    )
    const enrollment = created
      ? await Enrollment.query()
          .where('learnerId', created.id)
          .where('swimYearId', cycle.swimYear.id)
          .first()
      : null
    try {
      if (!enrollment) throw new EnrollmentException('No enrolment was created.')
      await stagesService.assignStages(school, {
        enrollmentId: enrollment.id,
        levelStageIds: learner.stages.map((stage) => stage.id),
      })
    } catch (error) {
      if (!(error instanceof EnrollmentException)) throw error
      warnings.push(`${learner.name} was signed up, but stages were not assigned: ${error.message}`)
    }
  }
  await AgentAction.create({
    agentGrantId: grant.id,
    membershipId: membership.id,
    tool: 'sign_up_learner',
    summary: `Signed up the ${contact.contactName} family: ${view.learners
      .map((learner) => `${learner.name} → ${learner.level} · ${learner.plan} (${learner.price})`)
      .join('; ')}`,
  })
  return {
    done: true,
    signupId: signup.id,
    ...view,
    learnerIds: signup.learners.map((learner) => ({
      learnerId: learner.id,
      name: `${learner.firstName} ${learner.lastName}`,
    })),
    ...(warnings.length ? { warnings } : {}),
  }
}

const phoneDigits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '').slice(-9)

const CONTACT_FIELDS = {
  contactName: 'parent name',
  contactPhone: 'phone',
  whatsapp: 'WhatsApp',
  contactEmail: 'email',
} as const
const LEARNER_FIELDS = {
  firstName: 'first name',
  lastName: 'last name',
  dateOfBirth: 'date of birth',
  gender: 'gender',
  nationality: 'nationality',
  residentialLocation: 'where they live',
  medicalInfo: 'medical information',
} as const

export type FamilyUpdate = {
  signupId: number
  contact?: Partial<Record<keyof typeof CONTACT_FIELDS, string>>
  learners?: Array<{ learnerId: number } & Partial<Record<keyof typeof LEARNER_FIELDS, string>>>
}

const shown = (value: unknown) =>
  value instanceof DateTime ? (value.year <= 1900 ? 'unknown' : value.toISODate()) : (value ?? '')

/** The fields of `current` that `wanted` changes, as { field: { from, to } }. */
function changesOf<T extends Record<string, string>>(
  labels: T,
  current: Record<string, unknown>,
  wanted: Partial<Record<keyof T, string>>
) {
  const changes: Record<string, { from: string; to: string }> = {}
  for (const [key, label] of Object.entries(labels)) {
    const to = wanted[key as keyof T]?.trim()
    if (to === undefined || to === '') continue
    const from = String(shown(current[key]))
    if (from !== to) changes[label] = { from, to }
  }
  return changes
}

/**
 * update_family: corrects a family's contact details and its learners' details, as Edit does in
 * the Sign-ups drawer. Only the fields passed change; blank ones are ignored.
 */
export async function updateFamilies(
  grant: AgentGrant,
  request: { families: FamilyUpdate[] },
  confirmationId?: string
) {
  const membership = grant.membership
  const access = await permissions.createAccessFor(membership)
  if (!access.permissions().includes('signup.view')) {
    throw new AgentToolError('Your role cannot edit family details.')
  }
  const signupIds = [...new Set(request.families.map((family) => family.signupId))]
  if (signupIds.length !== request.families.length) {
    throw new AgentToolError('List each family once, with all its changes together.')
  }
  if (signupIds.length > BULK_LIMIT) {
    throw new AgentToolError(`Update at most ${BULK_LIMIT} families at a time.`)
  }
  for (const family of request.families) {
    const email = family.contact?.contactEmail?.trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AgentToolError(`${email} is not an email address.`)
    }
    for (const learner of family.learners ?? []) {
      if (learner.dateOfBirth) {
        const born = DateTime.fromISO(learner.dateOfBirth)
        if (!born.isValid || born > DateTime.now() || born.year <= 1900) {
          throw new AgentToolError(
            `date_of_birth must be a real past date like 2016-04-21 (learner ${learner.learnerId}).`
          )
        }
      }
      if (learner.gender && !['Male', 'Female'].includes(learner.gender)) {
        throw new AgentToolError('gender must be Male or Female.')
      }
    }
  }

  return confirmedBatch({
    grant,
    tool: 'update_family',
    request,
    confirmationId,
    verb: 'Updated family details',
    previewNote:
      'Only the fields listed change, on the family and learner records the website shows. ' +
      'No email goes to the family.',
    // Log the family under the name it has now, so a TBC placeholder reads as the real name.
    logLine: (view) => {
      const renamed = (view.contact as Record<string, { to: string }> | undefined)?.['parent name']
      return `${renamed?.to ?? view.family} (${(view.fields as string[]).join(', ')})`
    },
    plan: async () => {
      const signups = await Signup.query()
        .where('schoolId', membership.schoolId)
        .whereIn('id', signupIds)
        .preload('learners')
      const others = await Signup.query()
        .where('schoolId', membership.schoolId)
        .whereNotIn('id', signupIds)
        .select('id', 'contactName', 'contactPhone', 'whatsapp', 'contactEmail')
      return request.families.map((family): BatchItem => {
        const signup = signups.find((candidate) => candidate.id === family.signupId)
        const contact = signup
          ? changesOf(CONTACT_FIELDS, signup.$attributes, family.contact ?? {})
          : {}
        const learnerChanges = (family.learners ?? []).map((wanted) => {
          const learner = signup?.learners.find((candidate) => candidate.id === wanted.learnerId)
          return {
            wanted,
            learner,
            changes: learner ? changesOf(LEARNER_FIELDS, learner.$attributes, wanted) : {},
          }
        })
        const fields = [
          ...Object.keys(contact),
          ...learnerChanges.flatMap((item) => Object.keys(item.changes)),
        ]
        const warnings: string[] = []
        const phone = family.contact?.contactPhone ?? family.contact?.whatsapp
        const email = family.contact?.contactEmail?.trim().toLowerCase()
        for (const other of others) {
          if (
            (phone &&
              phoneDigits(phone).length >= 7 &&
              [other.contactPhone, other.whatsapp].some(
                (value) => phoneDigits(value) === phoneDigits(phone)
              )) ||
            (email && other.contactEmail.toLowerCase() === email)
          ) {
            warnings.push(
              `Family ${other.id} (${other.contactName}) already has this phone or email.`
            )
          }
        }
        const view = {
          signupId: family.signupId,
          family: signup?.contactName ?? null,
          fields,
          ...(Object.keys(contact).length ? { contact } : {}),
          learners: learnerChanges
            .filter((item) => item.learner && Object.keys(item.changes).length)
            .map((item) => ({
              learnerId: item.learner!.id,
              name: `${item.learner!.firstName} ${item.learner!.lastName}`.trim(),
              changes: item.changes,
            })),
          ...(warnings.length ? { warnings } : {}),
        }
        const run = async () => {
          await db.transaction(async (trx) => {
            if (Object.keys(contact).length) {
              signup!.useTransaction(trx)
              for (const key of Object.keys(CONTACT_FIELDS) as Array<keyof typeof CONTACT_FIELDS>) {
                const value = family.contact?.[key]?.trim()
                if (value) signup![key] = key === 'contactEmail' ? value.toLowerCase() : value
              }
              await signup!.save()
            }
            for (const item of learnerChanges) {
              if (!item.learner || Object.keys(item.changes).length === 0) continue
              item.learner.useTransaction(trx)
              for (const key of Object.keys(LEARNER_FIELDS) as Array<keyof typeof LEARNER_FIELDS>) {
                const value = item.wanted[key]?.trim()
                if (!value) continue
                if (key === 'dateOfBirth') item.learner.dateOfBirth = DateTime.fromISO(value)
                else item.learner[key] = value
              }
              await item.learner.save()
            }
          })
        }
        if (!signup) return { view, run, skip: 'No family with this signup id at this school.' }
        const strangers = learnerChanges.filter((item) => !item.learner)
        if (strangers.length) {
          return {
            view,
            run,
            skip: `Learner ${strangers.map((item) => item.wanted.learnerId).join(', ')} is not on this family.`,
          }
        }
        if (fields.length === 0) return { view, run, skip: 'Nothing differs from what is saved.' }
        return { view, run }
      })
    },
  })
}
