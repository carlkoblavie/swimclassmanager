import type { HttpContext } from '@adonisjs/core/http'
import SchoolActivityTag from '#models/school_activity_tag'
import { ACTIVITY_TAG_COLORS, DEFAULT_ACTIVITY_TAG_COLOR } from '#values/activity_tag_color'
import {
  storeSchoolActivityTagValidator,
  updateSchoolActivityTagValidator,
} from '#validators/bank'

export default class ActivityBankTagsController {
  async store({ auth, request, response, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(storeSchoolActivityTagValidator)

    const existing = await SchoolActivityTag.query()
      .where('organisationId', organisationId)
      .where('isActive', true)
    const usedColors = new Set(existing.map((tag) => tag.color))
    let color = payload.color ?? DEFAULT_ACTIVITY_TAG_COLOR
    if (usedColors.has(color)) {
      color = ACTIVITY_TAG_COLORS.find((option) => !usedColors.has(option)) ?? color
    }

    await SchoolActivityTag.create({
      organisationId,
      name: payload.name,
      color,
      position: existing.length + 1,
      isActive: true,
    })

    session.flash('success', 'Activity tag added.')
    return response.redirect().toRoute('activity_bank.index')
  }

  async update({ auth, request, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const payload = await request.validateUsing(updateSchoolActivityTagValidator)
    const tag = await SchoolActivityTag.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    tag.name = payload.name
    if (payload.color) {
      const others = await SchoolActivityTag.query()
        .where('organisationId', organisationId)
        .whereNot('id', tag.id)
        .where('isActive', true)
      const usedColors = new Set(others.map((other) => other.color))
      tag.color = usedColors.has(payload.color)
        ? (ACTIVITY_TAG_COLORS.find((option) => !usedColors.has(option)) ?? payload.color)
        : payload.color
    }
    await tag.save()

    session.flash('success', 'Activity tag renamed.')
    return response.redirect().toRoute('activity_bank.index')
  }

  async destroy({ auth, response, params, session }: HttpContext) {
    const organisationId = auth.getUserOrFail().activeOrganisationId!
    const tag = await SchoolActivityTag.query()
      .where('id', params.id)
      .where('organisationId', organisationId)
      .firstOrFail()

    tag.isActive = false
    await tag.save()

    session.flash('success', 'Activity tag disabled.')
    return response.redirect().toRoute('activity_bank.index')
  }
}
