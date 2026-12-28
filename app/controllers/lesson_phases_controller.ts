import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import LessonPhase from '#models/lesson_phase'
import LessonPhaseService from '#services/lesson_phase_service'
import {
  moveLessonPhaseValidator,
  storeLessonPhaseValidator,
  updateLessonPhaseValidator,
} from '#validators/bank'

/** An organisation's lesson phases, managed beside its activity categories in the Activity bank. */
export default class LessonPhasesController {
  @inject()
  async store({ auth, request, response, session }: HttpContext, phases: LessonPhaseService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const { name } = await request.validateUsing(storeLessonPhaseValidator)
    const existing = await phases.forOrganisation(organisationId, { includeInactive: true })

    if (this.nameTaken(existing, name)) {
      session.flash('error', `A phase called "${name}" already exists.`)
      return response.redirect().back()
    }

    await LessonPhase.create({
      organisationId,
      name,
      position: Math.max(0, ...existing.map((phase) => phase.position)) + 1,
      numbered: false,
      isActive: true,
    })
    session.flash('success', 'Lesson phase added.')
    return response.redirect().back()
  }

  @inject()
  async update(
    { auth, request, response, params, session }: HttpContext,
    phases: LessonPhaseService
  ) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateLessonPhaseValidator)
    const existing = await phases.forOrganisation(organisationId, { includeInactive: true })
    const phase = existing.find((candidate) => candidate.id === Number(params.id))
    if (!phase) {
      return response.notFound()
    }
    if (this.nameTaken(existing, payload.name, phase.id)) {
      session.flash('error', `A phase called "${payload.name}" already exists.`)
      return response.redirect().back()
    }
    if (
      !payload.isActive &&
      existing.filter((other) => other.isActive).length === 1 &&
      phase.isActive
    ) {
      session.flash('error', 'Keep at least one phase on.')
      return response.redirect().back()
    }

    await db.transaction(async (trx) => {
      phase.useTransaction(trx)
      phase.merge(payload)
      await phase.save()
      // Lessons keep a copy of the phase's name, so a rename reaches the lessons that use it.
      await trx
        .from('lesson_activities')
        .where('lesson_phase_id', phase.id)
        .update({ phase: phase.name })
    })
    session.flash('success', 'Lesson phase saved.')
    return response.redirect().back()
  }

  /** Swap the phase with its neighbour, so lessons list their phases in the new order. */
  @inject()
  async move({ auth, request, response, params }: HttpContext, phases: LessonPhaseService) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const { direction } = await request.validateUsing(moveLessonPhaseValidator)
    const existing = await phases.forOrganisation(organisationId, { includeInactive: true })
    const index = existing.findIndex((candidate) => candidate.id === Number(params.id))
    if (index === -1) {
      return response.notFound()
    }
    const neighbour = existing[direction === 'up' ? index - 1 : index + 1]
    if (neighbour) {
      const ordered = existing
        .toSpliced(index, 1)
        .toSpliced(direction === 'up' ? index - 1 : index + 1, 0, existing[index])
      await db.transaction(async (trx) => {
        for (const [position, phase] of ordered.entries()) {
          phase.useTransaction(trx)
          phase.position = position + 1
          await phase.save()
        }
      })
    }
    return response.redirect().back()
  }

  protected nameTaken(phases: LessonPhase[], name: string, exceptId?: number) {
    return phases.some(
      (phase) =>
        phase.id !== exceptId && phase.name.trim().toLowerCase() === name.trim().toLowerCase()
    )
  }
}
