import vine from '@vinejs/vine'

export const updateLevelSettingsValidator = vine.create({
  available: vine.boolean(),
  // The Programs page term to return to.
  termId: vine.number().positive().withoutDecimals().optional(),
})
