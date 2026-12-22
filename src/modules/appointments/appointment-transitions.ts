import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AppointmentStatusEnum } from './enums/appointment-status.enum.js';

type TransitionTable = Partial<
  Record<
    AppointmentStatusEnum,
    Partial<Record<AppointmentStatusEnum, readonly RoleEnum[]>>
  >
>;

// Who may move an appointment from one status to another.
// The product owner has not yet signed off this matrix.
// A CUSTOMER entry only applies to the customer who requested the appointment.
// REJECTED, CANCELLED and COMPLETED are final, so they have no outgoing transitions.
export const ALLOWED_TRANSITIONS: TransitionTable = {
  [AppointmentStatusEnum.PENDING]: {
    [AppointmentStatusEnum.CONFIRMED]: [RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN],
    [AppointmentStatusEnum.REJECTED]: [RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN],
    [AppointmentStatusEnum.CANCELLED]: [RoleEnum.CUSTOMER, RoleEnum.ADMIN],
  },
  [AppointmentStatusEnum.CONFIRMED]: {
    [AppointmentStatusEnum.CANCELLED]: [
      RoleEnum.CUSTOMER,
      RoleEnum.CLINIC_ADMIN,
      RoleEnum.ADMIN,
    ],
    [AppointmentStatusEnum.COMPLETED]: [RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN],
  },
};

// Roles that review appointment requests: they approve or reject a PENDING one.
// The approve and reject endpoints use it for @Roles and for the scope lookup.
export const REVIEWER_ROLES = [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN] as const;

// Roles that may cancel an appointment from at least one status. The cancel endpoint
// uses it for @Roles and for the scope lookup; the matrix decides per status.
export const CANCELLER_ROLES = [
  RoleEnum.CUSTOMER,
  RoleEnum.CLINIC_ADMIN,
  RoleEnum.ADMIN,
] as const;

// Roles that may mark a CONFIRMED appointment as COMPLETED. The complete endpoint uses
// it for @Roles and for the scope lookup.
export const COMPLETER_ROLES = [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN] as const;

export function allowedRolesFor(
  from: AppointmentStatusEnum,
  to: AppointmentStatusEnum,
): readonly RoleEnum[] {
  return ALLOWED_TRANSITIONS[from]?.[to] ?? [];
}
