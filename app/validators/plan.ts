import vine from '@vinejs/vine'

/**
 * A plan's name/lessons-per-cycle bounds — shared with
 * `PlanRenameService` so the two can't drift apart.
 */
export const PLAN_NAME_MIN_LENGTH = 1
export const PLAN_NAME_MAX_LENGTH = 80
export const PLAN_LESSONS_PER_CYCLE_MIN = 1
export const PLAN_LESSONS_PER_CYCLE_MAX = 200

/** The new-plan page's query string: a Level to preselect. */
export const newPlanQueryValidator = vine.create({
  levelId: vine.number().withoutDecimals().positive().optional(),
})

/**
 * A plan on the Plans menu: what the website sells, the cohort Level it gives
 * access to, and its price (in cedis; the service stores minor units) —
 * plus this school's own price and whether this school sells it.
 */
export const planValidator = vine.withMetaData<{ organisationId: number }>().create({
  // The cohort Level must belong to the user's organisation.
  levelId: vine
    .number()
    .withoutDecimals()
    .positive()
    .exists(async (db, value, field) => {
      const level = await db
        .from('levels')
        .join('programs', 'programs.id', 'levels.program_id')
        .where('levels.id', value)
        .where('programs.organisation_id', field.meta.organisationId)
        .first()
      return Boolean(level)
    }),
  name: vine.string().trim().minLength(PLAN_NAME_MIN_LENGTH).maxLength(PLAN_NAME_MAX_LENGTH),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
  lessonsPerCycle: vine
    .number()
    .withoutDecimals()
    .min(PLAN_LESSONS_PER_CYCLE_MIN)
    .max(PLAN_LESSONS_PER_CYCLE_MAX),
  price: vine.number().min(0).decimal([0, 2]),
  position: vine.number().withoutDecimals().min(0).nullable().optional(),
  // This school's price; empty means "the plan's price".
  schoolPrice: vine.number().min(0).decimal([0, 2]).nullable().optional(),
  // Checkboxes: absent when unticked.
  availableAtSchool: vine.boolean().optional(),
  // On sale anywhere (organisation-wide); off takes the plan off the website.
  isActive: vine.boolean().optional(),
})
