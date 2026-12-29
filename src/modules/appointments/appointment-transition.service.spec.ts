import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { EntityManager } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { todayInAppTimezone } from '../../common/utils/date.util.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { AppointmentNotificationsService } from './appointment-notifications.service.js';
import {
  APPOINTMENT_DATE_PASSED,
  APPOINTMENT_INVALID_TRANSITION,
  APPOINTMENT_SELF_APPROVAL,
  AppointmentTransitionService,
  CLINIC_INACTIVE,
} from './appointment-transition.service.js';
import {
  allowedRolesFor,
  CANCELLER_ROLES,
  COMPLETER_ROLES,
  REVIEWER_ROLES,
} from './appointment-transitions.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum as S } from './enums/appointment-status.enum.js';

const APPOINTMENT_ID = 'appointment-1';
const OWNER_ID = 'customer-owner';
const CLINIC_ID = 'clinic-1';
const OTHER_CLINIC_ID = 'clinic-2';
const CLINIC_ADMIN_ID = 'clinic_admin-1';
const OTHER_CLINIC_ADMIN_ID = 'clinic-admin-of-clinic-2';

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) =>
  todayInAppTimezone(new Date(Date.now() + days * DAY_MS));

// Written out independently of ALLOWED_TRANSITIONS so the test checks the agreed rule,
// not a copy of the implementation.
const EXPECTED: Record<string, RoleEnum[]> = {
  [`${S.PENDING}->${S.CONFIRMED}`]: [RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN],
  [`${S.PENDING}->${S.REJECTED}`]: [RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN],
  [`${S.PENDING}->${S.CANCELLED}`]: [RoleEnum.CUSTOMER, RoleEnum.ADMIN],
  [`${S.CONFIRMED}->${S.CANCELLED}`]: [
    RoleEnum.CUSTOMER,
    RoleEnum.CLINIC_ADMIN,
    RoleEnum.ADMIN,
  ],
  [`${S.CONFIRMED}->${S.COMPLETED}`]: [RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN],
};

const STATUSES = Object.values(S);
const ROLES = Object.values(RoleEnum);

const MATRIX = STATUSES.flatMap((from) =>
  STATUSES.flatMap((to) =>
    ROLES.map((role) => ({
      from,
      to,
      role,
      allowed: (EXPECTED[`${from}->${to}`] ?? []).includes(role),
    })),
  ),
);

// The clinic_admins rows the tests run against: user id -> assigned clinic ids.
const CLINIC_ASSIGNMENTS: Record<string, string[]> = {
  [CLINIC_ADMIN_ID]: [CLINIC_ID],
  [OTHER_CLINIC_ADMIN_ID]: [OTHER_CLINIC_ID],
};

// The customer in the matrix is always the owner and the clinic admin always
// manages the appointment's clinic; ownership and clinic scope are tested separately.
function actorFor(role: RoleEnum) {
  return {
    sub: role === RoleEnum.CUSTOMER ? OWNER_ID : `${role.toLowerCase()}-1`,
    roles: [role],
  };
}

function appointment(status: S): AppointmentEntity {
  return Object.assign(new AppointmentEntity(), {
    id: APPOINTMENT_ID,
    status,
    requested_by: OWNER_ID,
    clinic_id: CLINIC_ID,
    appointment_date: inDays(1),
  });
}

describe('AppointmentTransitionService', () => {
  let service: AppointmentTransitionService;
  let stored: AppointmentEntity;
  // The clinic row findOne sees: null stands for a missing or soft-deleted clinic.
  let clinic: { id: string; is_active: boolean } | null;

  const updateQuery = {
    update: vi.fn(),
    set: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    execute: vi.fn(),
  };
  const manager = {
    exists: vi.fn(),
    findOne: vi.fn(),
    findOneOrFail: vi.fn(),
    insert: vi.fn(),
    createQueryBuilder: vi.fn(() => updateQuery),
  };
  const repository = {
    manager: {
      transaction: vi.fn((work: (m: typeof manager) => unknown) =>
        work(manager),
      ),
    },
  };
  const i18n = { t: vi.fn((key: string) => key) };
  const notify = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    for (const step of ['update', 'set', 'where', 'andWhere'] as const) {
      updateQuery[step].mockReturnValue(updateQuery);
    }
    updateQuery.execute.mockResolvedValue({ affected: 1 });
    clinic = { id: CLINIC_ID, is_active: true };
    manager.findOne.mockImplementation((entity: unknown) =>
      Promise.resolve(entity === ClinicEntity ? clinic : stored),
    );
    manager.findOneOrFail.mockImplementation(() =>
      Promise.resolve(
        Object.assign({}, stored, updateQuery.set.mock.lastCall?.[0]),
      ),
    );
    manager.insert.mockResolvedValue({});
    manager.exists.mockImplementation(
      (
        entity: unknown,
        { where }: { where: { user_id: string; clinic_id: string } },
      ) =>
        Promise.resolve(
          entity === ClinicAdminEntity &&
            (CLINIC_ASSIGNMENTS[where.user_id] ?? []).includes(where.clinic_id),
        ),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        AppointmentTransitionService,
        {
          provide: AppointmentNotificationsService,
          useValue: { notify },
        },
        {
          provide: getRepositoryToken(AppointmentEntity),
          useValue: repository,
        },
        { provide: I18nService, useValue: i18n },
      ],
    }).compile();
    service = moduleRef.get(AppointmentTransitionService);
  });

  describe('transition matrix', () => {
    it.each(MATRIX.filter((c) => c.allowed))(
      '$role may move $from -> $to',
      async ({ from, to, role }) => {
        stored = appointment(from);
        const actor = actorFor(role);

        const result = await service.transition(
          APPOINTMENT_ID,
          to,
          actor,
          'a reason',
        );

        expect(result.status).toBe(to);
        expect(updateQuery.andWhere).toHaveBeenCalledWith('status = :from', {
          from,
        });
        expect(manager.insert).toHaveBeenCalledWith(
          AppointmentStatusHistoryEntity,
          {
            appointment_id: APPOINTMENT_ID,
            changed_by: actor.sub,
            old_status: from,
            new_status: to,
            reason: 'a reason',
          },
        );
      },
    );

    it.each(MATRIX.filter((c) => !c.allowed))(
      '$role may not move $from -> $to',
      async ({ from, to, role }) => {
        stored = appointment(from);

        const error = await service
          .transition(APPOINTMENT_ID, to, actorFor(role), 'a reason')
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          error: APPOINTMENT_INVALID_TRANSITION,
        });
        expect(updateQuery.execute).not.toHaveBeenCalled();
        expect(manager.insert).not.toHaveBeenCalled();
      },
    );
  });

  it.each([S.CONFIRMED, S.REJECTED])(
    'lets exactly the reviewer roles move PENDING -> %s',
    (to) => {
      expect([...allowedRolesFor(S.PENDING, to)].sort()).toEqual(
        [...REVIEWER_ROLES].sort(),
      );
    },
  );

  it('lets exactly the canceller roles cancel from some status', () => {
    const cancellers = new Set(
      STATUSES.flatMap((from) => allowedRolesFor(from, S.CANCELLED)),
    );
    expect([...cancellers].sort()).toEqual([...CANCELLER_ROLES].sort());
  });

  it('lets exactly the completer roles complete, and only from CONFIRMED', () => {
    for (const from of STATUSES) {
      const expected = from === S.CONFIRMED ? [...COMPLETER_ROLES].sort() : [];
      expect([...allowedRolesFor(from, S.COMPLETED)].sort()).toEqual(expected);
    }
  });

  describe('ownership', () => {
    const stranger = { sub: 'customer-other', roles: [RoleEnum.CUSTOMER] };

    it.each([S.PENDING, S.CONFIRMED])(
      'hides a %s appointment from a customer who did not book it',
      async (from) => {
        stored = appointment(from);

        await expect(
          service.transition(APPOINTMENT_ID, S.CANCELLED, stranger),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(updateQuery.execute).not.toHaveBeenCalled();
      },
    );

    it('does not let a clinic admin use a customer-only cancel on someone else’s pending appointment', async () => {
      stored = appointment(S.PENDING);
      const actor = {
        sub: CLINIC_ADMIN_ID,
        roles: [RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER],
      };

      await expect(
        service.transition(APPOINTMENT_ID, S.CANCELLED, actor),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('clinic scope', () => {
    const otherClinicAdmin = {
      sub: OTHER_CLINIC_ADMIN_ID,
      roles: [RoleEnum.CLINIC_ADMIN],
    };

    it.each([
      [S.PENDING, S.CONFIRMED],
      [S.PENDING, S.REJECTED],
      [S.CONFIRMED, S.CANCELLED],
      [S.CONFIRMED, S.COMPLETED],
    ])(
      'hides a %s appointment from an admin of another clinic moving it to %s',
      async (from, to) => {
        stored = appointment(from);

        await expect(
          service.transition(APPOINTMENT_ID, to, otherClinicAdmin, 'a reason'),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(updateQuery.execute).not.toHaveBeenCalled();
        expect(manager.insert).not.toHaveBeenCalled();
      },
    );

    it('looks up the actor’s assignment to the appointment’s clinic', async () => {
      stored = appointment(S.PENDING);

      await service.transition(
        APPOINTMENT_ID,
        S.CONFIRMED,
        actorFor(RoleEnum.CLINIC_ADMIN),
      );

      expect(manager.exists).toHaveBeenCalledWith(ClinicAdminEntity, {
        where: { user_id: CLINIC_ADMIN_ID, clinic_id: CLINIC_ID },
      });
    });

    it('does not look up clinic assignments for an actor without CLINIC_ADMIN', async () => {
      stored = appointment(S.PENDING);

      await service.transition(
        APPOINTMENT_ID,
        S.CONFIRMED,
        actorFor(RoleEnum.ADMIN),
      );

      expect(manager.exists).not.toHaveBeenCalled();
    });

    describe('an admin of another clinic who booked the appointment as a customer', () => {
      const actor = {
        sub: OWNER_ID,
        roles: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
      };

      it('may cancel it as its owner', async () => {
        stored = appointment(S.PENDING);

        await expect(
          service.transition(APPOINTMENT_ID, S.CANCELLED, actor),
        ).resolves.toMatchObject({ status: S.CANCELLED });
      });

      it.each([S.CONFIRMED, S.REJECTED])(
        'may not move it PENDING -> %s',
        async (to) => {
          stored = appointment(S.PENDING);

          await expect(
            service.transition(APPOINTMENT_ID, to, actor, 'a reason'),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(updateQuery.execute).not.toHaveBeenCalled();
        },
      );

      it('may not complete it', async () => {
        stored = appointment(S.CONFIRMED);

        await expect(
          service.transition(APPOINTMENT_ID, S.COMPLETED, actor),
        ).rejects.toBeInstanceOf(ConflictException);
      });
    });
  });

  const expectRefused = async (
    change: Promise<unknown>,
    exception: new () => Error,
    error: string,
  ) => {
    const thrown = await change.catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(exception);
    expect(
      (thrown as UnprocessableEntityException).getResponse(),
    ).toMatchObject({ error });
    expect(updateQuery.execute).not.toHaveBeenCalled();
    expect(manager.insert).not.toHaveBeenCalled();
  };

  describe('approving', () => {
    it.each([RoleEnum.CLINIC_ADMIN, RoleEnum.ADMIN])(
      'refuses a %s approving their own booking',
      async (role) => {
        const actor = actorFor(role);
        stored = Object.assign(appointment(S.PENDING), { requested_by: actor.sub });

        await expectRefused(
          service.transition(APPOINTMENT_ID, S.CONFIRMED, actor),
          UnprocessableEntityException,
          APPOINTMENT_SELF_APPROVAL,
        );
      },
    );

    it('still lets a clinic admin reject their own booking', async () => {
      const actor = actorFor(RoleEnum.CLINIC_ADMIN);
      stored = Object.assign(appointment(S.PENDING), { requested_by: actor.sub });

      await expect(
        service.transition(APPOINTMENT_ID, S.REJECTED, actor, 'a reason'),
      ).resolves.toMatchObject({ status: S.REJECTED });
    });

    it('refuses a date that has passed', async () => {
      stored = Object.assign(appointment(S.PENDING), { appointment_date: inDays(-1) });

      await expectRefused(
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.ADMIN),
        ),
        UnprocessableEntityException,
        APPOINTMENT_DATE_PASSED,
      );
    });

    it('accepts an appointment for today', async () => {
      stored = Object.assign(appointment(S.PENDING), { appointment_date: inDays(0) });

      await expect(
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.ADMIN),
        ),
      ).resolves.toMatchObject({ status: S.CONFIRMED });
    });

    it.each([
      [S.PENDING, S.REJECTED],
      [S.PENDING, S.CANCELLED],
      [S.CONFIRMED, S.COMPLETED],
    ])('still moves a past appointment %s -> %s', async (from, to) => {
      stored = Object.assign(appointment(from), { appointment_date: inDays(-1) });

      await expect(
        service.transition(
          APPOINTMENT_ID,
          to,
          actorFor(RoleEnum.ADMIN),
          'a reason',
        ),
      ).resolves.toMatchObject({ status: to });
    });
  });

  describe.each([
    ['inactive', { id: CLINIC_ID, is_active: false }],
    ['soft-deleted', null],
  ])('at a clinic that is %s', (_state, closedClinic) => {
    beforeEach(() => {
      clinic = closedClinic;
    });

    it.each([
      [S.PENDING, S.CONFIRMED],
      [S.PENDING, S.REJECTED],
      [S.CONFIRMED, S.COMPLETED],
    ])('refuses %s -> %s', async (from, to) => {
      stored = appointment(from);

      await expectRefused(
        service.transition(
          APPOINTMENT_ID,
          to,
          actorFor(RoleEnum.ADMIN),
          'a reason',
        ),
        UnprocessableEntityException,
        CLINIC_INACTIVE,
      );
    });

    it.each([S.PENDING, S.CONFIRMED])(
      'still lets the customer cancel a %s appointment',
      async (from) => {
        stored = appointment(from);

        await expect(
          service.transition(
            APPOINTMENT_ID,
            S.CANCELLED,
            actorFor(RoleEnum.CUSTOMER),
          ),
        ).resolves.toMatchObject({ status: S.CANCELLED });
      },
    );

    it('reports a status that cannot change before the closed clinic', async () => {
      stored = appointment(S.COMPLETED);

      await expectRefused(
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.ADMIN),
        ),
        ConflictException,
        APPOINTMENT_INVALID_TRANSITION,
      );
    });
  });

  it('reads the clinic with a shared lock', async () => {
    stored = appointment(S.PENDING);

    await service.transition(
      APPOINTMENT_ID,
      S.CONFIRMED,
      actorFor(RoleEnum.ADMIN),
    );

    expect(manager.findOne).toHaveBeenCalledWith(ClinicEntity, {
      select: { id: true, is_active: true },
      where: { id: CLINIC_ID },
      lock: { mode: 'pessimistic_read' },
    });
  });

  describe('fields written per transition', () => {
    const admin = actorFor(RoleEnum.CLINIC_ADMIN);

    it('approve records the reviewer and review time', async () => {
      stored = appointment(S.PENDING);

      await service.transition(APPOINTMENT_ID, S.CONFIRMED, admin);

      expect(updateQuery.set).toHaveBeenCalledWith({
        status: S.CONFIRMED,
        reviewed_by: admin.sub,
        reviewed_at: expect.any(Date),
      });
      expect(manager.insert).toHaveBeenCalledWith(
        AppointmentStatusHistoryEntity,
        expect.objectContaining({ reason: null }),
      );
    });

    it('reject records the reviewer and the trimmed rejection reason', async () => {
      stored = appointment(S.PENDING);

      await service.transition(APPOINTMENT_ID, S.REJECTED, admin, '  Full  ');

      expect(updateQuery.set).toHaveBeenCalledWith({
        status: S.REJECTED,
        reviewed_by: admin.sub,
        reviewed_at: expect.any(Date),
        rejection_reason: 'Full',
      });
    });

    it.each([undefined, '', '   '])(
      'reject without a reason (%j) is refused before touching the database',
      async (reason) => {
        stored = appointment(S.PENDING);

        await expect(
          service.transition(APPOINTMENT_ID, S.REJECTED, admin, reason),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(repository.manager.transaction).not.toHaveBeenCalled();
      },
    );

    it('cancel records the cancellation reason without touching the review', async () => {
      stored = appointment(S.CONFIRMED);

      await service.transition(
        APPOINTMENT_ID,
        S.CANCELLED,
        actorFor(RoleEnum.CUSTOMER),
        'Pet recovered',
      );

      expect(updateQuery.set).toHaveBeenCalledWith({
        status: S.CANCELLED,
        cancellation_reason: 'Pet recovered',
      });
    });

    it('complete only changes the status', async () => {
      stored = appointment(S.CONFIRMED);

      await service.transition(APPOINTMENT_ID, S.COMPLETED, admin);

      expect(updateQuery.set).toHaveBeenCalledWith({ status: S.COMPLETED });
    });
  });

  it('reports a missing appointment as not found', async () => {
    manager.findOne.mockResolvedValueOnce(null);

    await expect(
      service.transition(APPOINTMENT_ID, S.CONFIRMED, actorFor(RoleEnum.ADMIN)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('concurrent changes', () => {
    it('refuses the change when the status moved after it was read', async () => {
      stored = appointment(S.PENDING);
      updateQuery.execute.mockResolvedValueOnce({ affected: 0 });

      const error = await service
        .transition(APPOINTMENT_ID, S.CONFIRMED, actorFor(RoleEnum.ADMIN))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        error: APPOINTMENT_INVALID_TRANSITION,
      });
      expect(manager.insert).not.toHaveBeenCalled();
    });

    it('lets only one of two admins acting at the same time succeed', async () => {
      stored = appointment(S.PENDING);
      // Both read PENDING; the database applies the guarded UPDATE to the first only.
      updateQuery.execute
        .mockResolvedValueOnce({ affected: 1 })
        .mockResolvedValueOnce({ affected: 0 });

      const results = await Promise.allSettled([
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.CLINIC_ADMIN),
        ),
        service.transition(
          APPOINTMENT_ID,
          S.REJECTED,
          actorFor(RoleEnum.ADMIN),
          'Fully booked',
        ),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(manager.insert).toHaveBeenCalledTimes(1);
    });
  });

  describe('afterCommit', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('runs once the transaction has committed, with the change', async () => {
      stored = appointment(S.PENDING);
      let committed = false;
      repository.manager.transaction.mockImplementationOnce(async (work) => {
        const result = await work(manager);
        committed = true;
        return result;
      });
      let committedWhenCalled: boolean | undefined;
      const hook = vi.spyOn(service, 'afterCommit').mockImplementation(() => {
        committedWhenCalled = committed;
        return Promise.resolve();
      });
      const admin = actorFor(RoleEnum.ADMIN);

      await service.transition(APPOINTMENT_ID, S.CONFIRMED, admin);

      expect(hook).toHaveBeenCalledWith({
        appointmentId: APPOINTMENT_ID,
        fromStatus: S.PENDING,
        toStatus: S.CONFIRMED,
        changedBy: admin.sub,
        reason: null,
      });
      expect(committedWhenCalled).toBe(true);
    });

    it('creates the notifications of the change', async () => {
      stored = appointment(S.PENDING);
      const admin = actorFor(RoleEnum.ADMIN);

      await service.transition(APPOINTMENT_ID, S.REJECTED, admin, 'Full');

      expect(notify).toHaveBeenCalledExactlyOnceWith({
        appointmentId: APPOINTMENT_ID,
        fromStatus: S.PENDING,
        toStatus: S.REJECTED,
        changedBy: admin.sub,
        reason: 'Full',
      });
    });

    it('logs a failed notification and keeps the committed change', async () => {
      stored = appointment(S.PENDING);
      // Rejects later, like a real query, so a hook that is not awaited is caught.
      notify.mockImplementationOnce(async () => {
        await Promise.resolve();
        throw new Error('notification down');
      });
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.ADMIN),
        ),
      ).resolves.toMatchObject({ status: S.CONFIRMED });
      expect(logError).toHaveBeenCalledTimes(1);
    });

    it('creates no notification when the transaction rolls back', async () => {
      stored = appointment(S.PENDING);
      // The work itself succeeds and the commit fails.
      repository.manager.transaction.mockImplementationOnce(async (work) => {
        await work(manager);
        throw new Error('commit failed');
      });

      await expect(
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.ADMIN),
        ),
      ).rejects.toThrow('commit failed');
      expect(notify).not.toHaveBeenCalled();
    });

    it('does not run when the change is refused', async () => {
      stored = appointment(S.COMPLETED);
      const hook = vi.spyOn(service, 'afterCommit');

      await expect(
        service.transition(
          APPOINTMENT_ID,
          S.CANCELLED,
          actorFor(RoleEnum.ADMIN),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(hook).not.toHaveBeenCalled();
    });

    it('does not fail a committed change when the hook throws', async () => {
      stored = appointment(S.PENDING);
      vi.spyOn(service, 'afterCommit').mockRejectedValueOnce(
        new Error('notification down'),
      );
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(
        service.transition(
          APPOINTMENT_ID,
          S.CONFIRMED,
          actorFor(RoleEnum.ADMIN),
        ),
      ).resolves.toMatchObject({ status: S.CONFIRMED });
      expect(logError).toHaveBeenCalledTimes(1);
    });
  });

  it('records the initial null -> PENDING history row in the caller’s transaction', async () => {
    const event = await service.recordInitialStatus(
      manager as unknown as EntityManager,
      APPOINTMENT_ID,
      OWNER_ID,
    );

    expect(manager.insert).toHaveBeenCalledWith(
      AppointmentStatusHistoryEntity,
      {
        appointment_id: APPOINTMENT_ID,
        changed_by: OWNER_ID,
        old_status: null,
        new_status: S.PENDING,
        reason: null,
      },
    );
    expect(event).toMatchObject({ fromStatus: null, toStatus: S.PENDING });
  });
});
