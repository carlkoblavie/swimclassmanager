import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import type { HttpContext } from '@adonisjs/core/http'
import CustomerPurchaseException from '#exceptions/customer_purchase_exception'
import School from '#models/school'
import Signup from '#models/signup'
import CustomerCatalogService from '#services/customer_catalog_service'
import CustomerPurchaseService from '#services/customer_purchase_service'
import LearnerEnrolmentService from '#services/learner_enrolment_service'
import SignupBillingService, { type RecordedPayment } from '#services/signup_billing_service'
import SignupCaptureService from '#services/signup_capture_service'
import SignupTransformer from '#transformers/signup_transformer'
import { initializeCustomerPurchaseValidator } from '#validators/customer_purchase'
import {
  SignupAdminIntent,
  addSignupPlansValidator,
  offboardLearnerValidator,
  recordPartPaymentValidator,
  storeSignupValidator,
  updateSignupContactValidator,
  updateSignupValidator,
} from '#validators/signup'
import { Gender } from '#values/gender'

export default class SignupsController {
  async create({ params, inertia }: HttpContext) {
    const school = await this.resolveSchool(params.organisationSlug, params.schoolSlug)

    return inertia.render('signups/create', {
      school: { name: school.name },
      organisationSlug: params.organisationSlug,
      schoolSlug: school.slug,
      genders: [Gender.MALE, Gender.FEMALE],
    })
  }

  @inject()
  async store(
    { params, request, response, session }: HttpContext,
    signupCapture: SignupCaptureService
  ) {
    const school = await this.resolveSchool(params.organisationSlug, params.schoolSlug)
    const payload = await request.validateUsing(storeSignupValidator)

    await signupCapture.capture(school, payload)

    session.flash('success', 'Your sign-up has been received.')
    return response.redirect().toRoute('signups.create', {
      organisationSlug: params.organisationSlug,
      schoolSlug: school.slug,
    })
  }

  /**
   * Signs up a parent (or adult learner) and their learners from inside the
   * app. It runs the website's registration, so the result is the same: a
   * pending purchase with an enrolment and payment per learner.
   */
  @inject()
  async register(
    { auth, request, response, session }: HttpContext,
    purchases: CustomerPurchaseService
  ) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const payload = await request.validateUsing(initializeCustomerPurchaseValidator)

    try {
      const signup = await purchases.captureRegistration(school, payload)
      const count = signup.learners.length
      session.flash('success', `Signed up ${count} learner${count === 1 ? '' : 's'}.`)
    } catch (error) {
      if (error instanceof CustomerPurchaseException) {
        session.flash('error', error.message)
        return response.redirect().back()
      }
      throw error
    }

    return response.redirect().toRoute('signups.index')
  }

  /** Puts learners already on the sign-up (such as imported ones) on a plan, adding them to its invoice. */
  @inject()
  async addPlans(
    { auth, params, request, response, session }: HttpContext,
    purchases: CustomerPurchaseService
  ) {
    const school = await School.findOrFail(auth.getUserOrFail().activeSchoolId!)
    const { learners } = await request.validateUsing(addSignupPlansValidator)
    const choices = learners.flatMap((learner) =>
      learner.planPublicId
        ? [{ learnerId: learner.learnerId, planPublicId: learner.planPublicId }]
        : []
    )

    try {
      const count = await purchases.addPlans(school, Number(params.id), choices)
      session.flash(
        'success',
        `Added ${count} learner${count === 1 ? '' : 's'} to the invoice. Email it when you're ready.`
      )
    } catch (error) {
      if (error instanceof CustomerPurchaseException) {
        session.flash('error', error.message)
        return response.redirect().back()
      }
      throw error
    }

    return response.redirect().back()
  }

  /** Withdraws a whole family: every learner still on the sign-up is offboarded. */
  @inject()
  async withdraw(
    { auth, params, request, response, session }: HttpContext,
    enrolment: LearnerEnrolmentService
  ) {
    const { reason } = await request.validateUsing(offboardLearnerValidator)
    const count = await enrolment.withdrawSignup(
      auth.getUserOrFail().activeSchoolId!,
      Number(params.id),
      reason || null
    )

    session.flash(
      'success',
      `Withdrew the sign-up and offboarded ${count} learner${count === 1 ? '' : 's'}.`
    )
    return response.redirect().back()
  }

  @inject()
  async index(
    { auth, inertia, request }: HttpContext,
    catalog: CustomerCatalogService,
    purchases: CustomerPurchaseService
  ) {
    const user = auth.getUserOrFail()
    const school = await School.findOrFail(user.activeSchoolId!)

    const signups = await Signup.query()
      .where('schoolId', user.activeSchoolId!)
      .preload('learners', (learnersQuery) =>
        learnersQuery.preload('enrollments', (enrollmentQuery) =>
          enrollmentQuery
            .preload('level')
            .preload('termPayments', (paymentQuery) => paymentQuery.preload('term'))
        )
      )
      .preload('purchases', (purchaseQuery) =>
        purchaseQuery
          .preload('items', (itemsQuery) =>
            itemsQuery.preload('enrollment', (enrollmentQuery) =>
              enrollmentQuery
                .preload('termPayments', (paymentQuery) => paymentQuery.preload('term'))
                .preload('plans', (plansQuery) => plansQuery.preload('plan').orderBy('id', 'desc'))
            )
          )
          .orderBy('createdAt', 'desc')
          .orderBy('id', 'desc')
      )
      .orderBy('created_at', 'desc')

    // What staff can sign a learner up for: the plans the website sells.
    const offer = await catalog.plansFor(school)
    // The cycle "Add plan" bills learners already on a sign-up for, if one is left.
    const planCycle = await purchases.planCycle(school).catch((error) => {
      if (error instanceof CustomerPurchaseException) {
        return null
      }
      throw error
    })

    return inertia.render('signups/index', {
      signups: SignupTransformer.transform(signups),
      planGroups: offer.programs.map((program) => ({
        group: program.name,
        items: program.plans.map((plan) => ({
          value: plan.publicId,
          label: `${plan.name} · ${plan.fee.formatted}`,
          levelPublicId: plan.levelPublicId,
        })),
      })),
      registrationOpen: offer.swimYear !== null,
      planCycle: planCycle
        ? {
            swimYearId: planCycle.swimYear.id,
            termId: planCycle.term.id,
            name: planCycle.term.name,
          }
        : null,
      // Finance links to a family's sign-up with ?signup=<id> to open its drawer.
      openSignupId: Number(request.qs().signup) || null,
    })
  }

  /** Corrects the parent's contact details; they apply to every learner on the sign-up. */
  async updateContact({ auth, params, request, response, session }: HttpContext) {
    const signup = await Signup.query()
      .where('id', params.id)
      .where('schoolId', auth.getUserOrFail().activeSchoolId!)
      .firstOrFail()
    signup.merge(await request.validateUsing(updateSignupContactValidator))
    await signup.save()

    session.flash('success', 'Saved the contact details.')
    return response.redirect().back()
  }

  @inject()
  async update(
    { auth, params, request, response, session }: HttpContext,
    billing: SignupBillingService
  ) {
    const user = auth.getUserOrFail()
    const schoolId = user.activeSchoolId!

    const signup = await Signup.query()
      .where('id', params.id)
      .where('schoolId', schoolId)
      .firstOrFail()

    if (request.input('intent') === SignupAdminIntent.RECORD_PART_PAYMENT) {
      const payload = await request.validateUsing(recordPartPaymentValidator)

      let payment
      try {
        payment = await billing.recordPartPayment(schoolId, signup.id, payload)
      } catch (error) {
        if (error instanceof CustomerPurchaseException) {
          session.flash('error', error.message)
          return response.redirect().back()
        }
        throw error
      }

      const receipt = payload.sendReceipt
        ? await this.receipt(billing, schoolId, signup, payment, user.email)
        : ''
      session.flash('success', `Payment recorded.${receipt}`)
      return response.redirect().back()
    }

    const payload = await request.validateUsing(updateSignupValidator)

    if (payload.intent === SignupAdminIntent.CLOSE_ENQUIRY) {
      const enquiry = await billing.closeEnquiry(schoolId, signup.id)
      if (!enquiry) {
        session.flash('error', 'Only enquiries without invoices can be closed.')
        return response.redirect().toRoute('signups.index')
      }

      session.flash('success', 'Enquiry closed.')
      return response.redirect().toRoute('signups.index')
    }

    if (payload.intent === SignupAdminIntent.REOPEN_ENQUIRY) {
      const enquiry = await billing.reopenEnquiry(schoolId, signup.id)
      if (!enquiry) {
        session.flash('error', 'Only enquiries without invoices can be reopened.')
        return response.redirect().toRoute('signups.index')
      }

      session.flash('success', 'Enquiry reopened.')
      return response.redirect().toRoute('signups.index')
    }

    if (payload.intent === SignupAdminIntent.EMAIL_INVOICE) {
      let invoice
      try {
        invoice = await billing.emailInvoice(schoolId, signup.id, user.email)
      } catch (error) {
        logger.error({ err: error, signupId: signup.id }, 'Emailing an invoice failed')
        session.flash('error', "The invoice couldn't be emailed. Please try again.")
        return response.redirect().back()
      }
      if (!invoice) {
        session.flash('error', 'This sign-up has nothing to invoice.')
        return response.redirect().back()
      }
      session.flash('success', `Invoice ${invoice.reference} emailed to ${signup.contactEmail}.`)
      return response.redirect().back()
    }

    if (payload.intent === SignupAdminIntent.INVOICE_SENT) {
      const purchase = await billing.markInvoiceSent(schoolId, signup.id)
      session.flash(
        purchase ? 'success' : 'error',
        purchase ? 'Invoice marked as sent.' : 'This sign-up has no purchase to update.'
      )
      return response.redirect().back()
    }

    const paid = await billing.markPaid(schoolId, signup.id)
    if (!paid) {
      session.flash('error', 'This sign-up has no purchase to update.')
      return response.redirect().back()
    }
    const receipt =
      payload.sendReceipt && paid.payment.amount > 0
        ? await this.receipt(billing, schoolId, signup, paid.payment, user.email)
        : ''
    session.flash('success', `Sign-up marked as paid.${receipt}`)
    return response.redirect().back()
  }

  /**
   * Emails a receipt and says how that went, for the flash message. A failed email never
   * undoes the payment it is for.
   */
  private async receipt(
    billing: SignupBillingService,
    schoolId: number,
    signup: Signup,
    payment: RecordedPayment,
    replyTo: string
  ): Promise<string> {
    try {
      await billing.emailReceipt(schoolId, signup.id, payment, replyTo)
      return ` Receipt emailed to ${signup.contactEmail}.`
    } catch (error) {
      logger.error({ err: error, signupId: signup.id }, 'Emailing a receipt failed')
      return " The receipt couldn't be emailed."
    }
  }

  private async resolveSchool(organisationSlug: string, schoolSlug: string): Promise<School> {
    return School.query()
      .where('slug', schoolSlug)
      .whereHas('organisation', (organisationQuery) => {
        organisationQuery.where('slug', organisationSlug)
      })
      .firstOrFail()
  }
}
