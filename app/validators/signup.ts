import vine from '@vinejs/vine'
import { Gender } from '#values/gender'
import { LearnerRelation } from '#values/learner_relation'
import { RegistrantRole } from '#values/registrant_role'

export const SignupAdminIntent = {
  INVOICE_SENT: 'invoice_sent',
  EMAIL_INVOICE: 'email_invoice',
  RECORD_PART_PAYMENT: 'record_part_payment',
  MARK_PAID: 'mark_paid',
  CLOSE_ENQUIRY: 'close_enquiry',
  REOPEN_ENQUIRY: 'reopen_enquiry',
} as const

export const storeSignupValidator = vine.create({
  contactName: vine.string().trim().minLength(1).maxLength(120),
  contactEmail: vine.string().trim().normalizeEmail().email().maxLength(254),
  contactPhone: vine.string().trim().minLength(1).maxLength(40),
  whatsapp: vine.string().trim().minLength(1).maxLength(40),
  message: vine.string().trim().maxLength(2000).optional(),
  registrantRole: vine.enum([RegistrantRole.GUARDIAN, RegistrantRole.ADULT_LEARNER]).optional(),
  learners: vine
    .array(
      vine.object({
        firstName: vine.string().trim().minLength(1).maxLength(80),
        lastName: vine.string().trim().minLength(1).maxLength(80),
        dateOfBirth: vine.date(),
        gender: vine.enum([Gender.MALE, Gender.FEMALE]),
        relation: vine
          .enum([
            LearnerRelation.MOTHER,
            LearnerRelation.FATHER,
            LearnerRelation.GUARDIAN,
            LearnerRelation.GRANDPARENT,
            LearnerRelation.SIBLING,
            LearnerRelation.SELF,
          ])
          .optional(),
        nationality: vine.string().trim().minLength(1).maxLength(80),
        residentialLocation: vine.string().trim().minLength(1).maxLength(200),
        medicalInfo: vine.string().trim().minLength(1).maxLength(2000),
        swimmingExperience: vine.string().trim().maxLength(2000).optional(),
      })
    )
    .minLength(1),
})

export const updateSignupValidator = vine.create({
  intent: vine.enum([
    SignupAdminIntent.INVOICE_SENT,
    SignupAdminIntent.EMAIL_INVOICE,
    SignupAdminIntent.MARK_PAID,
    SignupAdminIntent.CLOSE_ENQUIRY,
    SignupAdminIntent.REOPEN_ENQUIRY,
  ]),
  sendReceipt: vine.boolean().optional(),
})

/** An admin putting learners already on a sign-up on a plan; a blank plan skips that learner. */
export const addSignupPlansValidator = vine.create({
  learners: vine
    .array(
      vine.object({
        learnerId: vine.number().positive(),
        planPublicId: vine.string().trim().optional(),
      })
    )
    .minLength(1),
})

/** An admin correcting the parent's contact details on a sign-up. */
export const updateSignupContactValidator = vine.create({
  contactName: vine.string().trim().minLength(1).maxLength(120),
  contactEmail: vine.string().trim().normalizeEmail().email().maxLength(254),
  contactPhone: vine.string().trim().minLength(1).maxLength(40),
  whatsapp: vine.string().trim().minLength(1).maxLength(40),
})

/** Why a learner is leaving the school, if staff want to say. */
export const offboardLearnerValidator = vine.create({
  reason: vine.string().trim().maxLength(500).optional(),
})

/** An admin correcting a learner's details. A blank date of birth keeps the current one. */
export const updateLearnerValidator = vine.create({
  firstName: vine.string().trim().minLength(1).maxLength(80),
  lastName: vine.string().trim().minLength(1).maxLength(80),
  dateOfBirth: vine
    .date({ formats: ['YYYY-MM-DD'] })
    .beforeOrEqual('today')
    .optional(),
  gender: vine.enum([Gender.MALE, Gender.FEMALE]),
  relation: vine
    .enum([
      LearnerRelation.MOTHER,
      LearnerRelation.FATHER,
      LearnerRelation.GUARDIAN,
      LearnerRelation.GRANDPARENT,
      LearnerRelation.SIBLING,
      LearnerRelation.SELF,
    ])
    .optional(),
  nationality: vine.string().trim().minLength(1).maxLength(80),
  residentialLocation: vine.string().trim().minLength(1).maxLength(200),
  medicalInfo: vine.string().trim().minLength(1).maxLength(2000),
  swimmingExperience: vine.string().trim().maxLength(2000).optional(),
})

export const recordPartPaymentValidator = vine.create({
  intent: vine.literal(SignupAdminIntent.RECORD_PART_PAYMENT),
  learnerId: vine.number().withoutDecimals().positive(),
  termId: vine.number().withoutDecimals().positive(),
  amount: vine.number().min(0.01).decimal([0, 2]),
  sendReceipt: vine.boolean().optional(),
})

/** The uploaded sign-ups spreadsheet: a CSV, or an Excel / Google Sheets .xlsx. */
export const signupImportFileValidator = vine.create({
  file: vine.file({ size: '2mb', extnames: ['csv', 'xlsx'] }),
})

/**
 * One row of the sign-ups upload template: a learner and their parent's
 * details. The same rules as `storeSignupValidator`, flattened to the
 * template's column names.
 */
export const signupImportRowValidator = vine.create({
  parent_name: vine.string().trim().minLength(1).maxLength(120),
  parent_email: vine.string().trim().normalizeEmail().email().maxLength(254),
  parent_phone: vine.string().trim().minLength(1).maxLength(40),
  parent_whatsapp: vine.string().trim().minLength(1).maxLength(40),
  registrant_role: vine.enum([RegistrantRole.GUARDIAN, RegistrantRole.ADULT_LEARNER]).optional(),
  message: vine.string().trim().maxLength(2000).optional(),
  learner_first_name: vine.string().trim().minLength(1).maxLength(80),
  learner_last_name: vine.string().trim().minLength(1).maxLength(80),
  date_of_birth: vine.date({ formats: ['YYYY-MM-DD'] }).beforeOrEqual('today'),
  gender: vine.enum([Gender.MALE, Gender.FEMALE]),
  relation_to_learner: vine
    .enum([
      LearnerRelation.MOTHER,
      LearnerRelation.FATHER,
      LearnerRelation.GUARDIAN,
      LearnerRelation.GRANDPARENT,
      LearnerRelation.SIBLING,
      LearnerRelation.SELF,
    ])
    .optional(),
  nationality: vine.string().trim().minLength(1).maxLength(80),
  residential_location: vine.string().trim().minLength(1).maxLength(200),
  medical_info: vine.string().trim().minLength(1).maxLength(2000),
  swimming_experience: vine.string().trim().maxLength(2000).optional(),
})
