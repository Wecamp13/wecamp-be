import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { EntityManager } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import {
  APPOINTMENT_INVALID_TRANSITION,
  AppointmentTransitionService,
} from './appointment-transition.service.js';
import { allowedRolesFor, REVIEWER_ROLES } from './appointment-transitions.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum as S } from './enums/appointment-status.enum.js';

const APPOINTMENT_ID = 'appointment-1';
const OWNER_ID = 'customer-owner';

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

// The customer in the matrix is always the owner; ownership is tested separately.
function actorFor(role: RoleEnum) {
  return {
    sub: role === RoleEnum.CUSTOMER ? OWNER_ID : `${role.toLowerCase()}-1`,
    roles: [role],
  };
}

function appointment(status: S): AppointmentEntity {
  return {
    id: APPOINTMENT_ID,
    status,
    requested_by: OWNER_ID,
  } as AppointmentEntity;
}

describe('AppointmentTransitionService', () => {
  let service: AppointmentTransitionService;
  let stored: AppointmentEntity;

  const updateQuery = {
    update: vi.fn(),
    set: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    execute: vi.fn(),
  };
  const manager = {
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

  beforeEach(async () => {
    vi.clearAllMocks();
    for (const step of ['update', 'set', 'where', 'andWhere'] as const) {
      updateQuery[step].mockReturnValue(updateQuery);
    }
    updateQuery.execute.mockResolvedValue({ affected: 1 });
    manager.findOne.mockImplementation(() => Promise.resolve(stored));
    manager.findOneOrFail.mockImplementation(() =>
      Promise.resolve(
        Object.assign({}, stored, updateQuery.set.mock.lastCall?.[0]),
      ),
    );
    manager.insert.mockResolvedValue({});

    const moduleRef = await Test.createTestingModule({
      providers: [
        AppointmentTransitionService,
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
        sub: 'clinic-admin-1',
        roles: [RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER],
      };

      await expect(
        service.transition(APPOINTMENT_ID, S.CANCELLED, actor),
      ).rejects.toBeInstanceOf(ConflictException);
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
