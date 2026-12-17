// CONFIRMED vs APPROVED is still pending decision D01; the endpoint stays /approve.
export enum AppointmentStatusEnum {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  COMPLETED = 'COMPLETED',
}

// Statuses that hold a booking slot: used by the partial unique index that blocks duplicates.
export const ACTIVE_APPOINTMENT_STATUSES = [
  AppointmentStatusEnum.PENDING,
  AppointmentStatusEnum.CONFIRMED,
] as const;
