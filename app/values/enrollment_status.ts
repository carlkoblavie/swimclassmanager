export const EnrollmentStatus = {
  PENDING: 'pending',
  ACTIVE: 'active',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  // Offboarded: off classes and lessons, but anything unpaid is still owed.
  WITHDRAWN: 'withdrawn',
} as const

export type EnrollmentStatus = (typeof EnrollmentStatus)[keyof typeof EnrollmentStatus]
