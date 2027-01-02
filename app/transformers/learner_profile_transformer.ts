import { DateTime } from 'luxon'
import { BaseTransformer } from '@adonisjs/core/transformers'
import type Enrollment from '#models/enrollment'
import type Learner from '#models/learner'
import { WEEKDAY_NAMES } from '#transformers/swimming_class_transformer'
import { currentCyclePlan, type EnrollmentPlanSummary } from '#services/enrollment_plan_summary'

export type LearnerProfile = {
  learner: {
    id: number
    name: string
    initials: string
    // Null when the date of birth is a placeholder (unknown).
    age: number | null
    gender: string
    dateOfBirth: string
    joined: string
    medicalInfo: string
    swimmingExperience: string | null
    residentialLocation: string
    offboarded: boolean
  }
  guardian: {
    name: string
    email: string
    phone: string
    whatsapp: string | null
    relation: string
  } | null
  currentEnrollment: {
    id: number
    levelName: string
    stageName: string
    stageLevelName: string | null
    stages: Array<{
      levelStageId: number
      name: string
      levelId: number | null
      levelName: string | null
      position: number
      status: 'upcoming' | 'current' | 'completed'
    }>
    signupLevel: { id: number; name: string }
    leadInstructor: string | null
    assistantInstructors: string[]
    class: {
      id: number
      name: string
      weekday: string | null
      startTime: string | null
      durationMinutes: number
      instructor: string | null
    } | null
    startDate: string | null
    // Set while the enrolment is paused; resumeOn is formatted like "12 Jan".
    paused: { reason: string | null; resumeOn: string | null } | null
    paymentStatus: 'paid' | 'part_paid' | 'pending'
    price: number
    currency: string
    plan: {
      name: string
      price: number
      currency: string
      usage: EnrollmentPlanSummary['usage'] | null
      warnings: EnrollmentPlanSummary['warnings']
    } | null
    plans: EnrollmentPlanSummary[]
    termName: string | null
    lessons: Array<{
      id: number
      date: string
      durationMinutes: number
      status: 'upcoming' | 'taught'
    }>
  } | null
  pathway: Array<{
    id: number
    levelName: string
    stageName: string
    status: string
  }>
  skills: Array<{
    id: number
    name: string
    passCriteria: string
  }>
}

function initials(firstName: string, lastName: string) {
  return `${firstName[0] ?? ''}${lastName[0] ?? ''}`.toUpperCase()
}

function formatTime(value: string): string {
  const parsed = DateTime.fromFormat(value, 'HH:mm')
  return parsed.isValid ? parsed.toFormat('h:mm a') : value
}

function paymentStatus(enrollment: Enrollment): 'paid' | 'part_paid' | 'pending' {
  const payments =
    (enrollment.$preloaded as { termPayments?: Array<{ amount: number; amountPaid: number }> })
      .termPayments ?? []
  if (payments.length > 0 && payments.every((payment) => payment.amountPaid >= payment.amount)) {
    return 'paid'
  }
  if (payments.some((payment) => payment.amountPaid > 0)) {
    return 'part_paid'
  }
  return 'pending'
}

// The enrolment's current plan (see `currentCyclePlan`), with its usage when summarised.
function currentPlan(
  enrollment: Enrollment,
  summaries: Map<number, EnrollmentPlanSummary>
): {
  name: string
  price: number
  currency: string
  usage: EnrollmentPlanSummary['usage'] | null
  warnings: EnrollmentPlanSummary['warnings']
} | null {
  const plans =
    (
      enrollment.$preloaded as {
        plans?: Array<{
          id: number
          termId: number
          price: number
          currency: string
          $preloaded?: { plan?: { name: string } }
        }>
      }
    ).plans ?? []
  const match = currentCyclePlan(plans, enrollment.termId)
  const name = match?.$preloaded?.plan?.name
  if (!match || !name) {
    return null
  }
  const summary = summaries.get(match.id)
  return {
    name,
    price: match.price,
    currency: match.currency,
    usage: summary?.usage ?? null,
    warnings: summary?.warnings ?? [],
  }
}

export default class LearnerProfileTransformer extends BaseTransformer<Learner> {
  constructor(
    resource: Learner,
    // Lead + assistant instructors of the learner's current stage (per school).
    protected currentStageInstructors: { lead: string | null; assistants: string[] } = {
      lead: null,
      assistants: [],
    },
    // Usage and warnings of the current enrolment's plans, keyed by enrolment plan id.
    protected planSummaries: Map<number, EnrollmentPlanSummary> = new Map()
  ) {
    super(resource)
  }

  toObject(): LearnerProfile {
    const preloaded = this.resource.$preloaded as {
      signup?: {
        contactName: string
        contactEmail: string
        contactPhone: string
        whatsapp: string | null
      }
      enrollments?: Enrollment[]
    }
    const enrollments = preloaded.enrollments ?? []
    const currentEnrollment =
      enrollments.find((enrollment) => enrollment.status === 'active') ?? enrollments[0]
    const currentPreloaded = currentEnrollment?.$preloaded as
      | {
          level?: { name: string }
          term?: { name: string; swimYear?: { name: string } }
          swimmingClass?: {
            id: number
            name: string
            weekday?: number | null
            startTime?: string
            durationMinutes: number
            levelStage?: {
              name: string
              skills?: Array<{ id: number; name: string; passCriteria: string }>
            }
            classInstructors?: Array<{
              membership?: { user?: { fullName: string | null; email: string } }
            }>
          }
          lessons?: Array<{
            id: number
            date: DateTime
            durationMinutes: number | null
            concludedAt: DateTime | null
          }>
          enrollmentStages?: Array<{
            levelStageId: number
            status: 'upcoming' | 'current' | 'completed'
            position: number
            levelStage?: { name: string; levelId: number; level?: { name: string } }
          }>
        }
      | undefined
    const swimmingClass = currentPreloaded?.swimmingClass
    const lessons = currentPreloaded?.lessons ?? []
    const levelSkills = swimmingClass?.levelStage?.skills ?? []
    const instructor = swimmingClass?.classInstructors?.find((item) => item.membership)?.membership
      ?.user
    const firstName = this.resource.firstName
    const lastName = this.resource.lastName

    return {
      learner: {
        id: this.resource.id,
        name: `${firstName} ${lastName}`,
        initials: initials(firstName, lastName),
        age: this.resource.age,
        gender: this.resource.gender,
        dateOfBirth: this.resource.dateOfBirth.toFormat('d LLL yyyy'),
        joined: this.resource.createdAt.toFormat('LLL yyyy'),
        medicalInfo: this.resource.medicalInfo,
        swimmingExperience: this.resource.swimmingExperience,
        residentialLocation: this.resource.residentialLocation,
        offboarded: Boolean(this.resource.offboardedAt),
      },
      guardian: preloaded.signup
        ? {
            name: preloaded.signup.contactName,
            email: preloaded.signup.contactEmail,
            phone: preloaded.signup.contactPhone,
            whatsapp: preloaded.signup.whatsapp,
            relation: this.resource.relation ?? 'Guardian',
          }
        : null,
      currentEnrollment: currentEnrollment
        ? {
            id: currentEnrollment.id,
            levelName: currentPreloaded?.level?.name ?? 'Level not set',
            stageName: swimmingClass?.levelStage?.name ?? 'Stage not set',
            // Stages the learner is assigned to (new stage-based enrollment).
            stageLevelName:
              (currentPreloaded?.enrollmentStages ?? [])[0]?.levelStage?.level?.name ?? null,
            stages: (currentPreloaded?.enrollmentStages ?? []).map((stage) => ({
              levelStageId: stage.levelStageId,
              name: stage.levelStage?.name ?? 'Stage',
              levelId: stage.levelStage?.levelId ?? null,
              levelName: stage.levelStage?.level?.name ?? null,
              position: stage.position,
              status: stage.status,
            })),
            // The level the learner signed up for, where Assign stages starts.
            signupLevel: {
              id: currentEnrollment.levelId,
              name: currentPreloaded?.level?.name ?? '',
            },
            leadInstructor: this.currentStageInstructors.lead,
            assistantInstructors: this.currentStageInstructors.assistants,
            class: swimmingClass
              ? {
                  id: swimmingClass.id,
                  name: swimmingClass.name,
                  weekday:
                    swimmingClass.weekday === null || swimmingClass.weekday === undefined
                      ? null
                      : (WEEKDAY_NAMES[swimmingClass.weekday] ?? String(swimmingClass.weekday)),
                  startTime: swimmingClass.startTime ? formatTime(swimmingClass.startTime) : null,
                  durationMinutes: swimmingClass.durationMinutes,
                  instructor: instructor?.fullName?.trim() || instructor?.email || null,
                }
              : null,
            startDate: currentEnrollment.startDate?.toFormat('d LLL yyyy') ?? null,
            paused: currentEnrollment.pausedAt
              ? {
                  reason: currentEnrollment.pauseReason,
                  resumeOn: currentEnrollment.resumeOn?.toFormat('d LLL') ?? null,
                }
              : null,
            paymentStatus: paymentStatus(currentEnrollment),
            price: currentEnrollment.price,
            currency: currentEnrollment.currency,
            plan: currentPlan(currentEnrollment, this.planSummaries),
            // Every cycle's plan, latest cycle first.
            plans: [...this.planSummaries.values()].toSorted((a, b) => b.termId - a.termId),
            termName: currentPreloaded?.term
              ? `${currentPreloaded.term.swimYear?.name ?? ''} ${currentPreloaded.term.name}`.trim()
              : null,
            lessons: lessons.map((lesson) => ({
              id: lesson.id,
              date: lesson.date.toFormat('ccc d LLL'),
              durationMinutes: lesson.durationMinutes ?? swimmingClass?.durationMinutes ?? 0,
              status: lesson.concludedAt ? 'taught' : 'upcoming',
            })),
          }
        : null,
      pathway: enrollments.map((enrollment) => {
        const enrollmentPreloaded = enrollment.$preloaded as {
          level?: { name: string }
          swimmingClass?: { levelStage?: { name: string } }
        }
        return {
          id: enrollment.id,
          levelName: enrollmentPreloaded.level?.name ?? 'Level not set',
          stageName: enrollmentPreloaded.swimmingClass?.levelStage?.name ?? 'Stage not set',
          status: enrollment.status === 'active' ? 'Current' : enrollment.status,
        }
      }),
      skills: levelSkills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        passCriteria: skill.passCriteria,
      })),
    }
  }
}
