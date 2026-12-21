import vine from '@vinejs/vine'
import { Gender } from '#values/gender'
import { LearnerRelation } from '#values/learner_relation'
import { RegistrantRole } from '#values/registrant_role'

const isGiven = (value: unknown) => value !== undefined && value !== null

/**
 * Each learner buys exactly one thing: a plan (`planPublicId`) or — what the
 * live website still sends — a level (`levelPublicId`, which also resolves to
 * that level's backfilled plan). Neither, or both, is refused.
 */
const learnerProduct = vine
  .group([
    vine.group.if((data) => isGiven(data.planPublicId) && !isGiven(data.levelPublicId), {
      planPublicId: vine.string().trim().uuid(),
    }),
    vine.group.if((data) => isGiven(data.levelPublicId) && !isGiven(data.planPublicId), {
      levelPublicId: vine.string().trim().uuid(),
    }),
  ])
  .otherwise((_, field) => {
    field.report(
      'Choose exactly one of levelPublicId or planPublicId for each learner.',
      'exactly_one_product',
      field
    )
  })

export const initializeCustomerPurchaseValidator = vine.create({
  intent: vine.enum(['tryout', 'registration']).optional(),
  contactName: vine.string().trim().minLength(1).maxLength(120),
  contactEmail: vine.string().trim().normalizeEmail().email().maxLength(254),
  contactPhone: vine.string().trim().minLength(1).maxLength(40),
  whatsapp: vine.string().trim().minLength(1).maxLength(40),
  registrantRole: vine.enum([RegistrantRole.GUARDIAN, RegistrantRole.ADULT_LEARNER]).optional(),
  message: vine.string().trim().maxLength(2000).optional(),
  learners: vine
    .array(
      vine
        .object({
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
        .merge(learnerProduct)
    )
    .minLength(1)
    .maxLength(10)
    .optional(),
})
