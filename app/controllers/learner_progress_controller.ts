import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import mail from '@adonisjs/mail/services/main'
import { DateTime } from 'luxon'
import ParentFollowUpMail from '#mails/parent_follow_up'
import ClassLesson from '#models/class_lesson'
import IncidentReport from '#models/incident_report'
import EnrollmentStage from '#models/enrollment_stage'
import Learner from '#models/learner'
import LearnerAssessment from '#models/learner_assessment'
import LearnerComment from '#models/learner_comment'
import LearnerReflection from '#models/learner_reflection'
import LessonAttendance from '#models/lesson_attendance'
import LevelStage from '#models/level_stage'
import LevelStageSkill from '#models/level_stage_skill'
import Membership from '#models/membership'
import ParentFollowUp from '#models/parent_follow_up'
import School from '#models/school'
import Term from '#models/term'
import {
  SKILL_SCORE_MAX,
  absenceStreaks,
  creditsFor,
  instructorStageIds,
  learnerCurrentStage,
  passMark,
  viewerOf,
} from '#services/learner_progress_service'
import { permissions } from '#start/permissions'
import {
  confirmPlacementValidator,
  saveCommentValidator,
  saveReflectionValidator,
  sendFollowUpValidator,
  submitAssessmentValidator,
} from '#validators/learner_progress'
import { EnrollmentStageStatus } from '#values/enrollment_stage_status'
import { INCIDENT_KIND_LABELS, type IncidentKind } from '#values/incident_kind'

type Ctx = Pick<HttpContext, 'auth' | 'params'>

/**
 * The learner the request is about, as the viewer may see them: a learner enrolled at the active
 * school, and for teachers and assistant coaches only one whose current stage they teach.
 */
async function loadLearner({ auth, params }: Ctx) {
  const user = auth.getUserOrFail()
  const schoolId = user.activeSchoolId!
  const membership = await Membership.query()
    .where('schoolId', schoolId)
    .where('userId', user.id)
    .preload('roles')
    .firstOrFail()
  const learner = await Learner.query()
    .where('id', params.id)
    .whereHas('enrollments', (enrollmentQuery) => enrollmentQuery.where('schoolId', schoolId))
    .preload('signup')
    .firstOrFail()
  const stage = await learnerCurrentStage(schoolId, learner.id)
  const { ownOnly } = viewerOf(membership)
  if (ownOnly) {
    const own = await instructorStageIds(schoolId, membership.id)
    if (!stage || !own.includes(stage.levelStageId)) {
      throw new Exception('Learner not found', { status: 404 })
    }
  }
  return { user, schoolId, membership, learner, stage }
}

async function schoolTerm(schoolId: number, termId: number) {
  return Term.query()
    .where('id', termId)
    .whereHas('swimYear', (yearQuery) => yearQuery.where('schoolId', schoolId))
    .preload('swimYear')
    .firstOrFail()
}

/** The stage after `stage` on the same enrolment, if any. */
async function nextStageOf(stage: EnrollmentStage) {
  return EnrollmentStage.query()
    .where('enrollmentId', stage.enrollmentId)
    .where('position', '>', stage.position)
    .preload('levelStage')
    .orderBy('position')
    .first()
}

async function namesOf(membershipIds: Array<number | null>) {
  const ids = [...new Set(membershipIds.filter((id): id is number => Boolean(id)))]
  if (ids.length === 0) {
    return new Map<number, string>()
  }
  const memberships = await Membership.query().whereIn('id', ids).preload('user')
  return new Map(
    memberships.map((membership) => [
      membership.id,
      membership.user?.fullName ?? membership.user?.email ?? 'Staff',
    ])
  )
}

const day = (value: DateTime | null) => (value ? value.toFormat('d LLL yyyy') : null)

export default class LearnerProgressController {
  /** Everything the learner panel shows for one cycle, as JSON. */
  async show(ctx: HttpContext) {
    const { schoolId, membership, learner, stage } = await loadLearner(ctx)
    const term = await schoolTerm(schoolId, Number(ctx.request.input('termId')))
    const today = DateTime.now().setZone('Africa/Accra').startOf('day').toISODate()!
    const access = await permissions.createAccessFor(membership)
    const held = access.permissions()

    const marks = await LessonAttendance.query()
      .where('learnerId', learner.id)
      .whereHas('classLesson', (lessonQuery) => lessonQuery.where('termId', term.id))
    const markedIds = marks.map((mark) => mark.classLessonId)
    const lessons = await ClassLesson.query()
      .where('termId', term.id)
      .where('date', '<=', today)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .where((scope) => {
        scope.whereIn('id', markedIds.length ? markedIds : [0])
        if (stage) {
          scope.orWhereHas('swimmingClass', (classQuery) =>
            classQuery.where('levelStageId', stage.levelStageId).whereNull('cancelledAt')
          )
        }
      })
      .preload('swimmingClass')
      .orderBy('date')
      .orderBy('id')

    const requestedLessonId = Number(ctx.request.input('lessonId'))
    const stageLessons = lessons.filter(
      (lesson) => stage && lesson.swimmingClass.levelStageId === stage.levelStageId
    )
    const reflectLesson =
      stageLessons.find((lesson) => lesson.id === requestedLessonId) ?? stageLessons.at(-1) ?? null

    const [reflections, comment, assessments, followUps, credits, streaks] = await Promise.all([
      LearnerReflection.query()
        .where('learnerId', learner.id)
        .whereHas('classLesson', (lessonQuery) => lessonQuery.where('termId', term.id))
        .preload('classLesson', (lessonQuery) => lessonQuery.preload('swimmingClass')),
      LearnerComment.query().where('learnerId', learner.id).where('termId', term.id).first(),
      LearnerAssessment.query()
        .where('learnerId', learner.id)
        .where('termId', term.id)
        .orderBy('id'),
      ParentFollowUp.query().where('learnerId', learner.id).orderBy('id', 'desc'),
      creditsFor([learner.id], term.swimYear, schoolId),
      absenceStreaks([learner.id], schoolId),
    ])
    const skills = stage
      ? await LevelStageSkill.query().where('levelStageId', stage.levelStageId).orderBy('id')
      : []
    const nextStage = stage ? await nextStageOf(stage) : null
    const assessment = stage
      ? assessments.find((candidate) => candidate.levelStageId === stage.levelStageId)
      : undefined
    const names = await namesOf([
      ...reflections.map((reflection) => reflection.authorMembershipId),
      comment?.authorMembershipId ?? null,
      ...assessments.flatMap((row) => [row.submittedByMembershipId, row.confirmedByMembershipId]),
      ...followUps.map((followUp) => followUp.sentByMembershipId),
    ])
    const confirmed = assessments.filter((row) => row.confirmedAt)
    const confirmedStages = await LevelStage.query().whereIn(
      'id',
      confirmed.flatMap((row) => [row.levelStageId, row.nextLevelStageId ?? 0])
    )
    const stageNames = new Map(confirmedStages.map((row) => [row.id, row.name]))
    const streak = streaks.get(learner.id) ?? null
    const maxTotal = skills.length * SKILL_SCORE_MAX
    const markOf = new Map(marks.map((mark) => [mark.classLessonId, mark.status]))

    const incidents = await IncidentReport.query()
      .where('schoolId', schoolId)
      .whereHas('learners', (learnerQuery) => learnerQuery.where('learners.id', learner.id))
      .preload('classLesson', (lessonQuery) => lessonQuery.preload('swimmingClass'))
      .orderBy('id', 'desc')
    const reporters = await namesOf(incidents.map((incident) => incident.reportedByMembershipId))

    return ctx.response.json({
      learner: {
        id: learner.id,
        name: `${learner.firstName} ${learner.lastName}`.trim(),
        firstName: learner.firstName,
        parentName: learner.signup?.contactName ?? null,
        parentEmail: held.includes('parent.follow_up')
          ? (learner.signup?.contactEmail ?? null)
          : null,
      },
      stage: stage
        ? {
            id: stage.levelStageId,
            name: stage.levelStage.name,
            levelName: stage.levelStage.level?.name ?? null,
          }
        : null,
      term: { id: term.id, name: term.name },
      credits: credits.get(learner.id)!,
      attendance: lessons.map((lesson) => ({
        lessonId: lesson.id,
        dateLabel: lesson.date.toFormat('d LLL'),
        className: lesson.swimmingClass.name,
        isMakeup: lesson.isMakeup,
        status: markOf.get(lesson.id) ?? null,
      })),
      reflectLesson: reflectLesson
        ? {
            id: reflectLesson.id,
            dateLabel: reflectLesson.date.toFormat('ccc d LLL'),
            className: reflectLesson.swimmingClass.name,
          }
        : null,
      reflections: reflections
        .toSorted((a, b) => b.classLesson.date.toMillis() - a.classLesson.date.toMillis())
        .map((reflection) => ({
          lessonId: reflection.classLessonId,
          dateLabel: reflection.classLesson.date.toFormat('ccc d LLL'),
          className: reflection.classLesson.swimmingClass.name,
          strongPoints: reflection.strongPoints,
          weakPoints: reflection.weakPoints,
          nextFocus: reflection.nextFocus,
          author: reflection.authorMembershipId
            ? (names.get(reflection.authorMembershipId) ?? null)
            : null,
        })),
      comment: comment
        ? {
            body: comment.body,
            author: comment.authorMembershipId
              ? (names.get(comment.authorMembershipId) ?? null)
              : null,
            updatedOn: day(comment.updatedAt ?? comment.createdAt),
          }
        : null,
      assessment: {
        skills: skills.map((skill) => ({
          id: skill.id,
          name: skill.name,
          passCriteria: skill.passCriteria,
        })),
        scores: assessment?.scoreMap() ?? {},
        total: assessment?.total ?? null,
        maxTotal,
        passMark: passMark(maxTotal),
        submittedOn: day(assessment?.submittedAt ?? null),
        submittedBy: assessment?.submittedByMembershipId
          ? (names.get(assessment.submittedByMembershipId) ?? null)
          : null,
        decision: assessment?.decision ?? null,
        confirmedOn: day(assessment?.confirmedAt ?? null),
        nextStage: nextStage
          ? { id: nextStage.levelStageId, name: nextStage.levelStage.name }
          : null,
      },
      placements: confirmed.map((row) => ({
        from: stageNames.get(row.levelStageId) ?? 'Stage',
        to: row.nextLevelStageId ? (stageNames.get(row.nextLevelStageId) ?? null) : null,
        decision: row.decision,
        confirmedOn: day(row.confirmedAt),
        confirmedBy: row.confirmedByMembershipId
          ? (names.get(row.confirmedByMembershipId) ?? null)
          : null,
      })),
      streak: streak
        ? { missed: streak.missed, lastAbsentLessonId: streak.lastAbsentLessonId }
        : null,
      followUps: followUps.map((followUp) => ({
        sentOn: day(followUp.createdAt),
        missed: followUp.missedLessons,
        sentBy: followUp.sentByMembershipId
          ? (names.get(followUp.sentByMembershipId) ?? null)
          : null,
        forCurrentStreak: Boolean(
          streak && followUp.lastAbsentLessonId === streak.lastAbsentLessonId
        ),
      })),
      incidents: incidents.map((incident) => ({
        id: incident.id,
        kind: INCIDENT_KIND_LABELS[incident.kind as IncidentKind] ?? incident.kind,
        lesson: `${incident.classLesson.date.toFormat('ccc d LLL')}${incident.occurredTime ? ` · ${incident.occurredTime}` : ''} · ${incident.classLesson.swimmingClass?.name ?? 'Lesson'}`,
        whatHappened: incident.whatHappened,
        actionTaken: incident.actionTaken,
        parentInformed: Boolean(incident.parentInformed),
        reportedBy: incident.reportedByMembershipId
          ? (reporters.get(incident.reportedByMembershipId) ?? null)
          : null,
        reviewed: incident.reviewedAt !== null,
      })),
    })
  }

  /** The teacher's strong points, weak points and next focus for the learner at one lesson. */
  async saveReflection(ctx: HttpContext) {
    const { schoolId, membership, learner, stage } = await loadLearner(ctx)
    const payload = await ctx.request.validateUsing(saveReflectionValidator)
    const lesson = await ClassLesson.query()
      .where('id', payload.lessonId)
      .whereHas('swimmingClass', (classQuery) => classQuery.where('schoolId', schoolId))
      .preload('swimmingClass')
      .firstOrFail()
    if (!stage || lesson.swimmingClass.levelStageId !== stage.levelStageId) {
      ctx.session.flash('error', "That lesson isn't in this learner's stage.")
      return ctx.response.redirect().back()
    }
    await LearnerReflection.updateOrCreate(
      { classLessonId: lesson.id, learnerId: learner.id },
      {
        authorMembershipId: membership.id,
        strongPoints: payload.strongPoints || null,
        weakPoints: payload.weakPoints || null,
        nextFocus: payload.nextFocus || null,
      }
    )
    ctx.session.flash('success', 'Reflection saved.')
    return ctx.response.redirect().back()
  }

  /** The head coach's comment on the learner for the cycle. */
  async saveComment(ctx: HttpContext) {
    const { schoolId, membership, learner } = await loadLearner(ctx)
    const payload = await ctx.request.validateUsing(saveCommentValidator)
    const term = await schoolTerm(schoolId, payload.termId)
    await LearnerComment.updateOrCreate(
      { learnerId: learner.id, termId: term.id },
      { body: payload.body, authorMembershipId: membership.id }
    )
    ctx.session.flash('success', 'Comment saved.')
    return ctx.response.redirect().back()
  }

  /** The teacher's end-of-cycle scores for every skill of the learner's stage. */
  async submitAssessment(ctx: HttpContext) {
    const { schoolId, membership, learner, stage } = await loadLearner(ctx)
    const payload = await ctx.request.validateUsing(submitAssessmentValidator)
    const term = await schoolTerm(schoolId, payload.termId)
    if (!stage) {
      ctx.session.flash('error', 'This learner has no current stage to assess.')
      return ctx.response.redirect().back()
    }
    const skills = await LevelStageSkill.query().where('levelStageId', stage.levelStageId)
    const scores = new Map(payload.scores.map((entry) => [entry.skillId, entry.score]))
    if (skills.length === 0 || skills.some((skill) => !scores.has(skill.id))) {
      ctx.session.flash('error', 'Score every skill before sending.')
      return ctx.response.redirect().back()
    }
    const existing = await LearnerAssessment.query()
      .where('learnerId', learner.id)
      .where('termId', term.id)
      .where('levelStageId', stage.levelStageId)
      .first()
    if (existing?.confirmedAt) {
      ctx.session.flash('error', 'The head coach has already confirmed this assessment.')
      return ctx.response.redirect().back()
    }
    const scoreMap = Object.fromEntries(skills.map((skill) => [skill.id, scores.get(skill.id)!]))
    await LearnerAssessment.updateOrCreate(
      { learnerId: learner.id, termId: term.id, levelStageId: stage.levelStageId },
      {
        scores: JSON.stringify(scoreMap),
        total: Object.values(scoreMap).reduce((sum, score) => sum + score, 0),
        maxTotal: skills.length * SKILL_SCORE_MAX,
        submittedAt: DateTime.now(),
        submittedByMembershipId: membership.id,
      }
    )
    ctx.session.flash('success', 'Scores sent to the head coach.')
    return ctx.response.redirect().back()
  }

  /**
   * The head coach confirms the teacher's assessment: advancing moves the learner to their next
   * stage now; repeating keeps them where they are.
   */
  async confirmPlacement(ctx: HttpContext) {
    const { schoolId, membership, learner, stage } = await loadLearner(ctx)
    const payload = await ctx.request.validateUsing(confirmPlacementValidator)
    const term = await schoolTerm(schoolId, payload.termId)
    const assessment = stage
      ? await LearnerAssessment.query()
          .where('learnerId', learner.id)
          .where('termId', term.id)
          .where('levelStageId', stage.levelStageId)
          .whereNotNull('submittedAt')
          .first()
      : null
    if (!stage || !assessment) {
      ctx.session.flash('error', 'The teacher has not sent scores for this stage yet.')
      return ctx.response.redirect().back()
    }
    if (assessment.confirmedAt) {
      ctx.session.flash('error', 'This assessment is already confirmed.')
      return ctx.response.redirect().back()
    }
    const next = payload.decision === 'advance' ? await nextStageOf(stage) : null
    await db.transaction(async (trx) => {
      const now = DateTime.now()
      if (payload.decision === 'advance') {
        stage.useTransaction(trx)
        stage.status = EnrollmentStageStatus.COMPLETED
        stage.completedAt = now
        await stage.save()
        if (next) {
          next.useTransaction(trx)
          next.status = EnrollmentStageStatus.CURRENT
          next.startedAt = now
          await next.save()
        }
      }
      assessment.useTransaction(trx)
      assessment.decision = payload.decision
      assessment.nextLevelStageId =
        payload.decision === 'advance' ? (next?.levelStageId ?? null) : stage.levelStageId
      assessment.confirmedAt = now
      assessment.confirmedByMembershipId = membership.id
      await assessment.save()
    })
    ctx.session.flash(
      'success',
      payload.decision === 'repeat'
        ? `${learner.firstName} stays in ${stage.levelStage.name}.`
        : next
          ? `${learner.firstName} moves on to ${next.levelStage.name}.`
          : `${learner.firstName} has finished ${stage.levelStage.level?.name ?? 'the level'}.`
    )
    return ctx.response.redirect().back()
  }

  /** Emails the learner's parent about missed lessons, once per run of absences. */
  async sendFollowUp(ctx: HttpContext) {
    const { user, schoolId, membership, learner } = await loadLearner(ctx)
    const payload = await ctx.request.validateUsing(sendFollowUpValidator)
    const streaks = await absenceStreaks([learner.id], schoolId)
    const streak = streaks.get(learner.id)
    const to = learner.signup?.contactEmail
    if (!streak) {
      ctx.session.flash('error', `${learner.firstName} is no longer missing lessons.`)
      return ctx.response.redirect().back()
    }
    if (!to) {
      ctx.session.flash('error', `${learner.firstName}'s sign-up has no parent email.`)
      return ctx.response.redirect().back()
    }
    const already = await ParentFollowUp.query()
      .where('learnerId', learner.id)
      .where('lastAbsentLessonId', streak.lastAbsentLessonId)
      .first()
    if (already) {
      ctx.session.flash('error', 'A follow-up was already sent for these missed lessons.')
      return ctx.response.redirect().back()
    }
    const school = await School.findOrFail(schoolId)
    await mail.sendLater(
      new ParentFollowUpMail(to, school.name, user.email, payload.subject, payload.body)
    )
    await ParentFollowUp.create({
      learnerId: learner.id,
      lastAbsentLessonId: streak.lastAbsentLessonId,
      sentByMembershipId: membership.id,
      missedLessons: streak.missed,
      recipientEmail: to,
      subject: payload.subject,
      body: payload.body,
    })
    ctx.session.flash('success', `Email sent to ${learner.firstName}'s parent.`)
    return ctx.response.redirect().back()
  }
}
