import { fileURLToPath } from 'node:url';
import { Logger, ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Brackets, FindOperator, QueryFailedError } from 'typeorm';
import type { EntityTarget, FindManyOptions, FindOneOptions } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { todayInAppTimezone } from '../../common/utils/date.util.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import { applyAppointmentScope } from './appointment-scope.js';
import { AppointmentNotificationsService } from './appointment-notifications.service.js';
import { AppointmentTransitionService } from './appointment-transition.service.js';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  AppointmentStatusEnum,
} from './enums/appointment-status.enum.js';

const CUSTOMER_ID = '0c442ae0-e111-44aa-baa2-428aeb77409a';
const OTHER_CUSTOMER_ID = '5f0e2b8c-7d41-4c6a-9e3b-2a1d0c9b8e7f';
const PET_ID = 'ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf';
const CLINIC_ID = 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10';
const OTHER_CLINIC_ID = '2d9e5b70-1c84-4a63-b7f2-6e0a9c3d5814';
const SERVICE_ID = '9b1f3c2e-5a6d-4e7f-8a9b-0c1d2e3f4a5b';
const OTHER_CLINIC_SERVICE_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER_PET_ID = 'b1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
const ADMIN_ID = '7e6d5c4b-3a29-4180-9f7e-6d5c4b3a2918';
const CLINIC_ADMIN_ID = '4c3b2a19-0f8e-4d7c-8b6a-594837261504';
const OTHER_CLINIC_ADMIN_ID = '8a7b6c5d-4e3f-4a1b-9c8d-7e6f5a4b3c2d';

const DAY_MS = 24 * 60 * 60 * 1000;

interface StoredAppointment {
  id: string;
  pet_id: string;
  clinic_id: string;
  appointment_date: string;
  status: AppointmentStatusEnum;
  [key: string]: unknown;
}

function uniqueViolation(constraint: string) {
  return new QueryFailedError('INSERT', [], {
    code: '23505',
    constraint,
  } as unknown as Error);
}

describe('Appointments API', () => {
  const secret = 'appointments-endpoint-test-secret';
  const jwt = new JwtService({ secret });

  // A small in-memory stand-in for the tables this endpoint reads and writes.
  // deleted_at marks a soft-deleted row, which TypeORM hides unless withDeleted is set.
  let pets: { id: string; owner_user_id: string; deleted_at?: Date }[];
  let clinics: {
    id: string;
    name: string;
    is_active: boolean;
    deleted_at?: Date;
  }[];
  let services: {
    id: string;
    clinic_id: string;
    name: string;
    price: string;
    duration_minutes: number;
    is_active: boolean;
  }[];
  let stored: StoredAppointment[];
  let clinicAdmins: { user_id: string; clinic_id: string }[];
  // WHERE conditions of the last list or details query, in the order the service added them.
  let listConditions: string[];
  let histories: Record<string, unknown>[];
  // Lets a test make both concurrent requests pass the duplicate pre-check.
  let skipDuplicatePrecheck: boolean;
  const afterCommit = vi.fn();

  // excludedId skips one row, like the id: Not(id) of the update's pre-check.
  const isActiveDuplicate = (
    row: Omit<StoredAppointment, 'id'>,
    excludedId?: string,
  ) =>
    stored.some(
      (a) =>
        a.id !== excludedId &&
        a.pet_id === row.pet_id &&
        a.clinic_id === row.clinic_id &&
        a.appointment_date === row.appointment_date &&
        (ACTIVE_APPOINTMENT_STATUSES as readonly string[]).includes(a.status),
    );

  const visible = <R extends { deleted_at?: Date }>(
    rows: R[],
    withDeleted?: boolean,
  ) => (withDeleted ? rows : rows.filter((row) => !row.deleted_at));

  const manager = {
    exists: vi.fn(
      <T>(
        target: EntityTarget<T>,
        { where, withDeleted }: FindOneOptions<T>,
      ) => {
        const w = where as Record<string, unknown>;
        if (target === PetEntity) {
          return Promise.resolve(
            visible(pets, withDeleted).some(
              (p) => p.id === w.id && p.owner_user_id === w.owner_user_id,
            ),
          );
        }
        if (target === ClinicAdminEntity) {
          return Promise.resolve(
            clinicAdmins.some(
              (ca) => ca.user_id === w.user_id && ca.clinic_id === w.clinic_id,
            ),
          );
        }
        if (target === AppointmentEntity) {
          if (skipDuplicatePrecheck) return Promise.resolve(false);
          const excluded =
            w.id instanceof FindOperator && w.id.type === 'not'
              ? (w.id.value as string)
              : undefined;
          return Promise.resolve(
            isActiveDuplicate(w as Omit<StoredAppointment, 'id'>, excluded),
          );
        }
        throw new Error('unexpected exists');
      },
    ),
    findOne: vi.fn(
      <T>(
        target: EntityTarget<T>,
        { where, withDeleted }: FindOneOptions<T>,
      ) => {
        const w = where as Record<string, unknown>;
        if (target === ClinicEntity) {
          return Promise.resolve(
            visible(clinics, withDeleted).find((c) => c.id === w.id) ?? null,
          );
        }
        if (target === ClinicServiceEntity) {
          return Promise.resolve(
            services.find(
              (s) => s.id === w.id && s.clinic_id === w.clinic_id,
            ) ?? null,
          );
        }
        if (target === AppointmentEntity) {
          const row = stored.find((a) => a.id === w.id);
          return Promise.resolve(row ? { ...row } : null);
        }
        throw new Error('unexpected findOne');
      },
    ),
    findOneOrFail: vi.fn(
      <T>(target: EntityTarget<T>, { where }: FindOneOptions<T>) => {
        if (target !== AppointmentEntity) {
          throw new Error('unexpected findOneOrFail');
        }
        const w = where as Record<string, unknown>;
        return Promise.resolve({ ...stored.find((a) => a.id === w.id)! });
      },
    ),
    // The guarded UPDATEs of the transition service (status = :from) and of the
    // update endpoint (status = :status): the row changes only while it still has
    // that status. Like the partial unique index, an update that would make two
    // active appointments of one pet, clinic and date fails.
    createQueryBuilder: vi.fn(() => {
      let changes: Record<string, unknown> = {};
      const params: Record<string, unknown> = {};
      const qb = {
        update: (target: unknown) => {
          if (target !== AppointmentEntity)
            throw new Error('unexpected update');
          return qb;
        },
        set: (values: Record<string, unknown>) => {
          changes = values;
          return qb;
        },
        where: (condition: string, values: Record<string, unknown>) => {
          if (condition !== 'id = :id') throw new Error(condition);
          Object.assign(params, values);
          return qb;
        },
        andWhere: (condition: string, values: Record<string, unknown>) => {
          if (condition === 'status = :from') {
            params.expected = values.from;
          } else if (condition === 'status = :status') {
            params.expected = values.status;
          } else {
            throw new Error(condition);
          }
          return qb;
        },
        execute: () => {
          const row = stored.find(
            (a) => a.id === params.id && a.status === params.expected,
          );
          const next = row && { ...row, ...changes };
          if (
            next &&
            (ACTIVE_APPOINTMENT_STATUSES as readonly string[]).includes(
              next.status,
            ) &&
            isActiveDuplicate(next, next.id)
          ) {
            return Promise.reject(
              uniqueViolation('UQ_appointments_active_pet_clinic_date'),
            );
          }
          if (row) {
            updatesInTransaction?.push({ row, previous: { ...row } });
            Object.assign(row, changes);
          }
          return Promise.resolve({ affected: row ? 1 : 0 });
        },
      };
      return qb;
    }),
    insert: vi.fn(
      <T>(target: EntityTarget<T>, values: Record<string, unknown>) => {
        if (target === AppointmentEntity) {
          const row = values as StoredAppointment;
          // Mirrors the partial unique index on active appointments.
          if (isActiveDuplicate(row)) {
            return Promise.reject(
              uniqueViolation('UQ_appointments_active_pet_clinic_date'),
            );
          }
          const id = `appointment-${stored.length + 1}`;
          stored.push({ ...row, id });
          return Promise.resolve({ identifiers: [{ id }] });
        }
        if (target === AppointmentStatusHistoryEntity) {
          histories.push(values);
          return Promise.resolve({ identifiers: [{ id: 'history' }] });
        }
        throw new Error('unexpected insert');
      },
    ),
  };

  // Rows the running transaction updated, with their values before the update.
  let updatesInTransaction:
    { row: StoredAppointment; previous: StoredAppointment }[] | undefined;

  // Like a real transaction: rows it wrote are removed again and rows it
  // updated get their old values back if it throws.
  const transaction = vi.fn(async (work: (m: unknown) => Promise<unknown>) => {
    const written: object[] = [];
    const updated: { row: StoredAppointment; previous: StoredAppointment }[] =
      [];
    updatesInTransaction = updated;
    const scoped = {
      ...manager,
      insert: async <T>(
        target: EntityTarget<T>,
        values: Record<string, unknown>,
      ) => {
        const result = await manager.insert(target, values);
        written.push(
          target === AppointmentEntity ? stored.at(-1)! : histories.at(-1)!,
        );
        return result;
      },
    };
    try {
      return await work(scoped);
    } catch (error) {
      stored = stored.filter((row) => !written.includes(row));
      histories = histories.filter((row) => !written.includes(row));
      for (const { row, previous } of updated) {
        for (const key of Object.keys(row)) delete row[key];
        Object.assign(row, previous);
      }
      throw error;
    } finally {
      updatesInTransaction = undefined;
    }
  });

  const withRelations = (row: StoredAppointment) => {
    const clinic = clinics.find((c) => c.id === row.clinic_id)!;
    const service = services.find((s) => s.id === row.clinic_service_id);
    return {
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      cancellation_reason: null,
      created_at: new Date('2026-12-18T08:00:00.000Z'),
      updated_at: new Date('2026-12-18T08:00:00.000Z'),
      ...row,
      pet: { id: row.pet_id, name: 'Milo', species: 'Dog' },
      clinic: { id: clinic.id, name: clinic.name },
      clinic_service: service ? { id: service.id, name: service.name } : null,
      requester: { id: row.requested_by, full_name: 'Alice' },
      reviewer: row.reviewed_by
        ? { id: row.reviewed_by, full_name: 'Dr. Bob' }
        : null,
    };
  };

  const findOneOrFail = vi.fn(({ where }: { where: { id: string } }) =>
    Promise.resolve(withRelations(stored.find((a) => a.id === where.id)!)),
  );

  // Runs the list and details queries against the in-memory rows. Each WHERE string the service
  // may add maps to a predicate; an unknown one fails the test instead of being ignored.
  const ASSIGNED_CLINICS = '(SELECT assigned_clinics)';
  const sortKey = (value: unknown) =>
    value instanceof Date ? value.toISOString() : String(value);

  const createQueryBuilder = vi.fn((alias: string) => {
    listConditions = [];
    return fakeListQuery(alias, []);
  });

  // clone() copies the conditions added so far, like TypeORM's clone().
  function fakeListQuery(
    alias: string,
    inherited: ((row: StoredAppointment) => boolean)[],
  ) {
    const predicates = [...inherited];
    const order: [string, 'ASC' | 'DESC'][] = [];
    let offset = 0;
    let limit = Number.POSITIVE_INFINITY;

    const predicateFor = (
      condition: string,
      params: Record<string, unknown>,
    ): ((row: StoredAppointment) => boolean) => {
      listConditions.push(condition);
      switch (condition) {
        case `${alias}.requested_by = :scopeUserId`:
          return (row) => row.requested_by === params.scopeUserId;
        case `${alias}.clinic_id IN ${ASSIGNED_CLINICS}`:
          return (row) =>
            clinicAdmins.some(
              (ca) =>
                ca.user_id === params.scopeUserId &&
                ca.clinic_id === row.clinic_id,
            );
        case '1 = 0':
          return () => false;
        case `${alias}.id = :id`:
          return (row) => row.id === params.id;
        case `${alias}.status = :status`:
          return (row) => row.status === params.status;
        case `${alias}.clinic_id = :clinicId`:
          return (row) => row.clinic_id === params.clinicId;
        case `${alias}.pet_id = :petId`:
          return (row) => row.pet_id === params.petId;
        case `${alias}.appointment_date >= :fromDate`:
          return (row) => row.appointment_date >= (params.fromDate as string);
        case `${alias}.appointment_date <= :toDate`:
          return (row) => row.appointment_date <= (params.toDate as string);
        default:
          throw new Error(`unexpected condition: ${condition}`);
      }
    };

    const matching = () =>
      stored.filter((row) => predicates.every((match) => match(row)));

    const sub = {
      select: () => sub,
      from: () => sub,
      where: () => sub,
      getQuery: () => ASSIGNED_CLINICS,
    };
    const qb = {
      alias,
      andWhere: (where: string | Brackets, params = {}) => {
        if (where instanceof Brackets) {
          const anyOf: ((row: StoredAppointment) => boolean)[] = [];
          listConditions.push('(');
          where.whereFactory({
            orWhere: (condition: string) =>
              anyOf.push(predicateFor(condition, params)),
          } as never);
          listConditions.push(')');
          predicates.push((row) => anyOf.some((match) => match(row)));
        } else {
          predicates.push(predicateFor(where, params));
        }
        return qb;
      },
      subQuery: () => sub,
      clone: () => fakeListQuery(alias, predicates),
      withDeleted: () => qb,
      leftJoin: () => qb,
      addSelect: () => qb,
      orderBy: (field: string, direction: 'ASC' | 'DESC') => {
        order.splice(0, order.length, [field, direction]);
        return qb;
      },
      addOrderBy: (field: string, direction: 'ASC' | 'DESC') => {
        order.push([field, direction]);
        return qb;
      },
      offset: (value: number) => {
        offset = value;
        return qb;
      },
      limit: (value: number) => {
        limit = value;
        return qb;
      },
      getCount: () => Promise.resolve(matching().length),
      getOne: () => {
        const [row] = matching();
        return Promise.resolve(row ? withRelations(row) : null);
      },
      getMany: () => {
        const rows = matching().sort((a, b) => {
          for (const [field, direction] of order) {
            const key = field.slice(alias.length + 1);
            const left = sortKey(a[key]);
            const right = sortKey(b[key]);
            if (left !== right) {
              const result = left < right ? -1 : 1;
              return direction === 'ASC' ? result : -result;
            }
          }
          return 0;
        });
        return Promise.resolve(
          rows.slice(offset, offset + limit).map(withRelations),
        );
      },
    };
    return qb;
  }

  // Names of the users who change statuses, for the changed_by of history rows.
  const userNames: Record<string, string> = {
    [CUSTOMER_ID]: 'Alice',
    [CLINIC_ADMIN_ID]: 'Dr. Bob',
    [ADMIN_ID]: 'Carol Admin',
  };

  // Reads the in-memory history rows of one appointment, sorted by the order
  // the service asks for, so a wrong order fails the test.
  const findHistories = vi.fn(
    ({ where, order }: FindManyOptions<AppointmentStatusHistoryEntity>) => {
      const { appointment_id } = where as { appointment_id: string };
      const keys = Object.entries(order ?? {}) as [string, 'ASC' | 'DESC'][];
      const rows = histories
        .filter((row) => row.appointment_id === appointment_id)
        .sort((a, b) => {
          for (const [key, direction] of keys) {
            const left = sortKey(a[key]);
            const right = sortKey(b[key]);
            if (left !== right) {
              const result = left < right ? -1 : 1;
              return direction === 'ASC' ? result : -result;
            }
          }
          return 0;
        });
      return Promise.resolve(
        rows.map((row) => ({
          ...row,
          changer: {
            id: row.changed_by,
            full_name: userNames[row.changed_by as string],
          },
        })),
      );
    },
  );

  let app: INestApplication<App>;

  const tokenFor = (sub: string, role: string | string[] = RoleEnum.CUSTOMER) =>
    jwt.sign({
      sub,
      roles: Array.isArray(role) ? role : [role],
      jti: `test-${sub}`,
    });

  const today = todayInAppTimezone();
  const tomorrow = todayInAppTimezone(new Date(Date.now() + DAY_MS));
  const yesterday = todayInAppTimezone(new Date(Date.now() - DAY_MS));

  const closeClinic = (state: string) => {
    const clinic = clinics.find((c) => c.id === CLINIC_ID)!;
    if (state === 'inactive') clinic.is_active = false;
    else clinic.deleted_at = new Date();
  };

  const validBody = {
    pet_id: PET_ID,
    clinic_id: CLINIC_ID,
    clinic_service_id: SERVICE_ID,
    appointment_date: tomorrow,
  };

  const create = (
    body: object,
    { sub = CUSTOMER_ID, role = RoleEnum.CUSTOMER, language = 'en' } = {},
  ) =>
    request(app.getHttpServer())
      .post('/api/appointments')
      .auth(tokenFor(sub, role), { type: 'bearer' })
      .set('Accept-Language', language)
      .send(body);

  const appointment = (
    id: string,
    fields: {
      pet_id: string;
      clinic_id: string;
      requested_by: string;
      appointment_date: string;
      status: AppointmentStatusEnum;
      created_at: string;
    },
  ): StoredAppointment => ({
    id,
    clinic_service_id: fields.clinic_id === CLINIC_ID ? SERVICE_ID : null,
    service_name_snapshot: 'General Check-up',
    service_price_snapshot: '200000.00',
    service_duration_snapshot: 30,
    symptoms: null,
    notes: null,
    ...fields,
    created_at: new Date(fields.created_at),
  });

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', secret);
    const module = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        I18nModule.forRoot({
          fallbackLanguage: 'en',
          loaderOptions: {
            path: fileURLToPath(new URL('../../../i18n', import.meta.url)),
          },
          resolvers: [AcceptLanguageResolver],
        }),
      ],
      controllers: [AppointmentsController],
      providers: [
        AppointmentsService,
        AppointmentTransitionService,
        {
          provide: AppointmentNotificationsService,
          useValue: { notify: vi.fn() },
        },
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(AppointmentEntity),
          useValue: {
            manager: { transaction },
            findOneOrFail,
            createQueryBuilder,
          },
        },
        {
          provide: getRepositoryToken(AppointmentStatusHistoryEntity),
          useValue: { find: findHistories },
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    const transitions = app.get(AppointmentTransitionService);
    vi.spyOn(transitions, 'afterCommit').mockImplementation(afterCommit);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    afterCommit.mockResolvedValue(undefined);
    skipDuplicatePrecheck = false;
    pets = [
      { id: PET_ID, owner_user_id: CUSTOMER_ID },
      { id: OTHER_PET_ID, owner_user_id: OTHER_CUSTOMER_ID },
    ];
    clinics = [
      { id: CLINIC_ID, name: 'Sunrise Pet Clinic', is_active: true },
      { id: OTHER_CLINIC_ID, name: 'Riverside Vet', is_active: true },
    ];
    services = [
      {
        id: SERVICE_ID,
        clinic_id: CLINIC_ID,
        name: 'General Check-up',
        price: '200000.00',
        duration_minutes: 30,
        is_active: true,
      },
      {
        id: OTHER_CLINIC_SERVICE_ID,
        clinic_id: OTHER_CLINIC_ID,
        name: 'Vaccination',
        price: '350000',
        duration_minutes: 20,
        is_active: true,
      },
    ];
    stored = [];
    histories = [];
    clinicAdmins = [
      { user_id: CLINIC_ADMIN_ID, clinic_id: CLINIC_ID },
      { user_id: OTHER_CLINIC_ADMIN_ID, clinic_id: OTHER_CLINIC_ID },
    ];
    listConditions = [];
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  describe('POST /api/appointments', () => {
    it('creates a PENDING appointment with a service snapshot and initial history', async () => {
      const response = await create({
        ...validBody,
        symptoms: '  Scratching ears  ',
        notes: '   ',
      }).expect(201);

      expect(response.body).toEqual({
        code: 201,
        message: 'Success',
        data: {
          id: 'appointment-1',
          status: AppointmentStatusEnum.PENDING,
          appointment_date: tomorrow,
          symptoms: 'Scratching ears',
          notes: null,
          service_name_snapshot: 'General Check-up',
          service_price_snapshot: 200000,
          service_duration_snapshot: 30,
          rejection_reason: null,
          cancellation_reason: null,
          reviewed_at: null,
          created_at: '2026-12-18T08:00:00.000Z',
          updated_at: '2026-12-18T08:00:00.000Z',
          pet: { id: PET_ID, name: 'Milo', species: 'Dog' },
          clinic: { id: CLINIC_ID, name: 'Sunrise Pet Clinic' },
          clinic_service: { id: SERVICE_ID, name: 'General Check-up' },
          requested_by: { id: CUSTOMER_ID, full_name: 'Alice' },
          reviewed_by: null,
        },
      });
      expect(stored).toEqual([
        expect.objectContaining({
          requested_by: CUSTOMER_ID,
          clinic_service_id: SERVICE_ID,
          service_name_snapshot: 'General Check-up',
          service_price_snapshot: '200000.00',
          service_duration_snapshot: 30,
          status: AppointmentStatusEnum.PENDING,
        }),
      ]);
      expect(histories).toEqual([
        {
          appointment_id: 'appointment-1',
          changed_by: CUSTOMER_ID,
          old_status: null,
          new_status: AppointmentStatusEnum.PENDING,
          reason: null,
        },
      ]);
      // Clinic and service rows stay share-locked until the booking commits.
      for (const target of [ClinicEntity, ClinicServiceEntity]) {
        expect(manager.findOne).toHaveBeenCalledWith(
          target,
          expect.objectContaining({ lock: { mode: 'pessimistic_read' } }),
        );
      }
      expect(afterCommit).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          appointmentId: 'appointment-1',
          fromStatus: null,
          toStatus: AppointmentStatusEnum.PENDING,
        }),
      );
    });

    it('accepts today as the appointment date', async () => {
      await create({ ...validBody, appointment_date: today }).expect(201);
    });

    it('accepts an explicit null for symptoms and notes', async () => {
      const response = await create({
        ...validBody,
        symptoms: null,
        notes: null,
      }).expect(201);
      expect(response.body.data).toMatchObject({ symptoms: null, notes: null });
    });

    it('rejects requested_by and status from the client instead of trusting them', async () => {
      const response = await create({
        ...validBody,
        requested_by: OTHER_CUSTOMER_ID,
        status: AppointmentStatusEnum.CONFIRMED,
      }).expect(400);
      expect(response.body.message).toEqual(
        expect.arrayContaining([
          'Field requested_by is not allowed.',
          'Field status is not allowed.',
        ]),
      );
      expect(transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['a past date', { appointment_date: yesterday }],
      ['an impossible date', { appointment_date: '2026-02-30' }],
      ['a date with a time', { appointment_date: `${tomorrow}T09:00:00Z` }],
      ['a missing date', { appointment_date: undefined }],
      ['a missing service', { clinic_service_id: undefined }],
      ['a malformed pet id', { pet_id: 'not-a-uuid' }],
      ['symptoms over 1000 characters', { symptoms: 'x'.repeat(1001) }],
      ['notes over 1000 characters', { notes: 'x'.repeat(1001) }],
      ['symptoms that are not text', { symptoms: 123 }],
    ])('returns 400 for %s', async (_case, override) => {
      await create({ ...validBody, ...override }).expect(400);
      expect(transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['vi', 'từ hôm nay trở đi'],
      ['en', 'today or later'],
    ])('translates the past date error in %s', async (language, text) => {
      const response = await create(
        { ...validBody, appointment_date: yesterday },
        { language },
      ).expect(400);
      expect(response.body.message).toEqual([expect.stringContaining(text)]);
    });

    it.each([
      [
        'en',
        'You are not signed in or your session is invalid.',
        'Only accounts with the CUSTOMER role can book an appointment.',
      ],
      [
        'vi',
        'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
        'Chỉ tài khoản có vai trò CUSTOMER được đặt lịch hẹn.',
      ],
    ])(
      'returns a translated 401 without a token and 403 for a non-customer in %s',
      async (language, unauthorized, forbidden) => {
        const anonymous = await request(app.getHttpServer())
          .post('/api/appointments')
          .set('Accept-Language', language)
          .send(validBody)
          .expect(401);
        expect(anonymous.body).toEqual({
          statusCode: 401,
          message: unauthorized,
          error: 'Unauthorized',
        });
        for (const role of [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN]) {
          const response = await create(validBody, { role, language }).expect(
            403,
          );
          expect(response.body).toEqual({
            statusCode: 403,
            message: forbidden,
            error: 'Forbidden',
          });
        }
        expect(transaction).not.toHaveBeenCalled();
      },
    );

    it("returns 404 for another customer's pet without creating anything", async () => {
      const response = await create(validBody, {
        sub: OTHER_CUSTOMER_ID,
      }).expect(404);
      expect(response.body).toEqual({
        statusCode: 404,
        message: 'Pet not found.',
        error: 'Not Found',
      });
      expect(stored).toEqual([]);
    });

    it('returns 404 for a soft-deleted pet or clinic', async () => {
      pets[0].deleted_at = new Date();
      const pet = await create(validBody).expect(404);
      expect(pet.body.message).toBe('Pet not found.');

      delete pets[0].deleted_at;
      clinics[0].deleted_at = new Date();
      const clinic = await create(validBody).expect(404);
      expect(clinic.body.message).toBe('Clinic not found.');
      expect(stored).toEqual([]);
    });

    it('returns 404 for a missing clinic and 422 for an inactive one', async () => {
      const missing = await create({
        ...validBody,
        clinic_id: '082de563-f430-42e6-bae1-4155af2bce6c',
      }).expect(404);
      expect(missing.body.message).toBe('Clinic not found.');

      clinics[0].is_active = false;
      const inactive = await create(validBody).expect(422);
      expect(inactive.body).toEqual({
        statusCode: 422,
        message: 'This clinic is not accepting appointments right now.',
        error: 'CLINIC_INACTIVE',
      });
      expect(stored).toEqual([]);
    });

    it('returns 422 SERVICE_NOT_IN_CLINIC for a service of another clinic or a missing one', async () => {
      for (const clinic_service_id of [
        OTHER_CLINIC_SERVICE_ID,
        '6eba551c-073c-4fb5-96c1-7c124abd64cb',
      ]) {
        const response = await create({
          ...validBody,
          clinic_service_id,
        }).expect(422);
        expect(response.body.error).toBe('SERVICE_NOT_IN_CLINIC');
      }
      expect(stored).toEqual([]);
    });

    it('returns 422 SERVICE_INACTIVE for an inactive service', async () => {
      services[0].is_active = false;
      const response = await create(validBody, { language: 'vi' }).expect(422);
      expect(response.body).toMatchObject({
        error: 'SERVICE_INACTIVE',
        message: 'Dịch vụ đã chọn hiện không còn cung cấp.',
      });
    });

    it('returns 409 for a duplicate active appointment but allows one after cancellation', async () => {
      await create(validBody).expect(201);
      const response = await create(validBody).expect(409);
      expect(response.body).toEqual({
        statusCode: 409,
        message:
          'This pet already has a pending or confirmed appointment at this clinic on the selected date.',
        error: 'APPOINTMENT_DUPLICATE',
      });
      expect(stored).toHaveLength(1);

      stored[0].status = AppointmentStatusEnum.CANCELLED;
      await create(validBody).expect(201);
      await create({ ...validBody, appointment_date: today }).expect(201);
    });

    it('lets only one of two concurrent duplicate requests succeed', async () => {
      // Both requests pass the pre-check; the unique index stops the second insert.
      skipDuplicatePrecheck = true;
      const results = await Promise.all([create(validBody), create(validBody)]);

      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      const conflict = results.find((r) => r.status === 409)!;
      expect(conflict.body.error).toBe('APPOINTMENT_DUPLICATE');
      expect(stored).toHaveLength(1);
      expect(histories).toHaveLength(1);
      expect(afterCommit).toHaveBeenCalledOnce();
    });

    it('still returns 201 when the notification hook fails after commit', async () => {
      afterCommit.mockRejectedValue(new Error('notification down'));
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      await create(validBody).expect(201);
      expect(stored).toHaveLength(1);
      expect(logError).toHaveBeenCalledOnce();
      logError.mockRestore();
    });
  });

  describe('GET /api/appointments', () => {
    beforeEach(() => {
      // Two customers with appointments at two clinics, one clinic admin per clinic.
      stored = [
        appointment('a1', {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: '2026-12-20',
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        appointment('a2', {
          pet_id: PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: '2026-12-22',
          status: AppointmentStatusEnum.CONFIRMED,
          created_at: '2026-12-18T09:00:00.000Z',
        }),
        appointment('a3', {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: '2026-12-10',
          status: AppointmentStatusEnum.COMPLETED,
          created_at: '2026-12-18T07:00:00.000Z',
        }),
        appointment('a4', {
          pet_id: OTHER_PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: '2026-12-21',
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
        appointment('a5', {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: '2026-12-25',
          status: AppointmentStatusEnum.REJECTED,
          created_at: '2026-12-18T11:00:00.000Z',
        }),
      ];
    });

    const list = (
      query: Record<string, string | number> = {},
      {
        sub = CUSTOMER_ID,
        role = RoleEnum.CUSTOMER as string | string[],
        language = 'en',
      } = {},
    ) =>
      request(app.getHttpServer())
        .get('/api/appointments')
        .query(query)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);

    const idsOf = (response: request.Response) =>
      (response.body.data.items as { id: string }[]).map((item) => item.id);

    it.each([
      [
        'a customer sees only their own requests',
        CUSTOMER_ID,
        RoleEnum.CUSTOMER,
        ['a2', 'a1', 'a3'],
      ],
      [
        'another customer sees only theirs',
        OTHER_CUSTOMER_ID,
        RoleEnum.CUSTOMER,
        ['a5', 'a4'],
      ],
      [
        'a clinic admin sees only their clinic',
        CLINIC_ADMIN_ID,
        RoleEnum.CLINIC_ADMIN,
        ['a4', 'a1', 'a3'],
      ],
      [
        'another clinic admin sees only theirs',
        OTHER_CLINIC_ADMIN_ID,
        RoleEnum.CLINIC_ADMIN,
        ['a5', 'a2'],
      ],
      [
        'an admin sees every appointment',
        ADMIN_ID,
        RoleEnum.ADMIN,
        ['a5', 'a4', 'a2', 'a1', 'a3'],
      ],
    ])('%s', async (_case, sub, role, expected) => {
      const response = await list({}, { sub, role }).expect(200);
      expect(idsOf(response)).toEqual(expected);
      expect(response.body.data.meta).toEqual({
        total: expected.length,
        page: 1,
        limit: 10,
        total_pages: 1,
      });
    });

    it('shows nothing to a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      const response = await list(
        {},
        { sub: CLINIC_ADMIN_ID, role: RoleEnum.CLINIC_ADMIN },
      ).expect(200);
      expect(response.body.data).toEqual({
        items: [],
        meta: { total: 0, page: 1, limit: 10, total_pages: 0 },
      });
    });

    it('shows both sets to an account that is customer and clinic admin', async () => {
      const response = await list(
        {},
        { sub: CUSTOMER_ID, role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN] },
      ).expect(200);
      // CUSTOMER_ID is not assigned to a clinic yet, so only their own requests show.
      expect(idsOf(response)).toEqual(['a2', 'a1', 'a3']);

      clinicAdmins.push({ user_id: CUSTOMER_ID, clinic_id: CLINIC_ID });
      const withClinic = await list(
        {},
        { sub: CUSTOMER_ID, role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN] },
      ).expect(200);
      expect(idsOf(withClinic)).toEqual(['a4', 'a2', 'a1', 'a3']);
    });

    it('applies the data scope before any filter', async () => {
      await list(
        { status: 'PENDING', clinic_id: CLINIC_ID },
        { sub: CLINIC_ADMIN_ID, role: RoleEnum.CLINIC_ADMIN },
      ).expect(200);
      expect(listConditions).toEqual([
        '(',
        `appointment.clinic_id IN (SELECT assigned_clinics)`,
        ')',
        'appointment.status = :status',
        'appointment.clinic_id = :clinicId',
      ]);
    });

    it('adds no scope condition for an admin', async () => {
      await list({}, { sub: ADMIN_ID, role: RoleEnum.ADMIN }).expect(200);
      expect(listConditions).toEqual([]);
    });

    it.each([
      [
        "a customer filtering by another customer's pet",
        { pet_id: OTHER_PET_ID },
        CUSTOMER_ID,
        RoleEnum.CUSTOMER,
      ],
      [
        'a clinic admin filtering by another clinic',
        { clinic_id: OTHER_CLINIC_ID },
        CLINIC_ADMIN_ID,
        RoleEnum.CLINIC_ADMIN,
      ],
      [
        'a clinic admin filtering by a pet seen only at another clinic',
        { pet_id: PET_ID, status: 'CONFIRMED' },
        CLINIC_ADMIN_ID,
        RoleEnum.CLINIC_ADMIN,
      ],
    ])(
      'returns an empty list, not an error, for %s',
      async (_case, query, sub, role) => {
        const response = await list(query, { sub, role }).expect(200);
        expect(response.body.data).toEqual({
          items: [],
          meta: { total: 0, page: 1, limit: 10, total_pages: 0 },
        });
      },
    );

    it("narrows a customer's list to one of their clinics", async () => {
      const response = await list({ clinic_id: OTHER_CLINIC_ID }).expect(200);
      expect(idsOf(response)).toEqual(['a2']);
    });

    it.each([
      [{ status: 'PENDING' }, ['a4', 'a1']],
      [{ pet_id: OTHER_PET_ID }, ['a5', 'a4']],
      [{ clinic_id: CLINIC_ID }, ['a4', 'a1', 'a3']],
      [{ from_date: '2026-12-21' }, ['a5', 'a4', 'a2']],
      [{ to_date: '2026-12-20' }, ['a1', 'a3']],
      [{ from_date: '2026-12-20', to_date: '2026-12-22' }, ['a4', 'a2', 'a1']],
      [{ from_date: '2026-12-21', to_date: '2026-12-21' }, ['a4']],
      [{ status: 'PENDING', clinic_id: OTHER_CLINIC_ID }, []],
    ])('filters an admin list by %o', async (query, expected) => {
      const response = await list(query, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
      }).expect(200);
      expect(idsOf(response)).toEqual(expected);
      expect(response.body.data.meta.total).toBe(expected.length);
    });

    it.each([
      [
        { sort_by: 'appointment_date', sort_order: 'ASC' },
        ['a3', 'a1', 'a4', 'a2', 'a5'],
      ],
      [{ sort_by: 'appointment_date' }, ['a5', 'a2', 'a4', 'a1', 'a3']],
      [
        { sort_by: 'created_at', sort_order: 'ASC' },
        ['a3', 'a1', 'a2', 'a4', 'a5'],
      ],
      // Ties on status fall back to the newest id first.
      [
        { sort_by: 'status', sort_order: 'ASC' },
        ['a3', 'a2', 'a4', 'a1', 'a5'],
      ],
    ])('sorts by %o', async (query, expected) => {
      const response = await list(query, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
      }).expect(200);
      expect(idsOf(response)).toEqual(expected);
    });

    it('pages the list and reports the pagination meta', async () => {
      const admin = { sub: ADMIN_ID, role: RoleEnum.ADMIN };
      const second = await list({ page: 2, limit: 2 }, admin).expect(200);
      expect(idsOf(second)).toEqual(['a2', 'a1']);
      expect(second.body.data.meta).toEqual({
        total: 5,
        page: 2,
        limit: 2,
        total_pages: 3,
      });

      const last = await list({ page: 3, limit: 2 }, admin).expect(200);
      expect(idsOf(last)).toEqual(['a3']);

      const beyond = await list({ page: 4, limit: 2 }, admin).expect(200);
      expect(beyond.body.data).toEqual({
        items: [],
        meta: { total: 5, page: 4, limit: 2, total_pages: 3 },
      });
    });

    it('returns the standard appointment object for each item', async () => {
      const response = await list({ pet_id: PET_ID, status: 'PENDING' }).expect(
        200,
      );
      expect(response.body).toMatchObject({ code: 200, message: 'Success' });
      expect(response.body.data.items).toEqual([
        {
          id: 'a1',
          status: 'PENDING',
          appointment_date: '2026-12-20',
          symptoms: null,
          notes: null,
          service_name_snapshot: 'General Check-up',
          service_price_snapshot: 200000,
          service_duration_snapshot: 30,
          rejection_reason: null,
          cancellation_reason: null,
          reviewed_at: null,
          created_at: '2026-12-18T08:00:00.000Z',
          updated_at: '2026-12-18T08:00:00.000Z',
          pet: { id: PET_ID, name: 'Milo', species: 'Dog' },
          clinic: { id: CLINIC_ID, name: 'Sunrise Pet Clinic' },
          clinic_service: { id: SERVICE_ID, name: 'General Check-up' },
          requested_by: { id: CUSTOMER_ID, full_name: 'Alice' },
          reviewed_by: null,
        },
      ]);
    });

    it.each([
      ['en', 'The to date cannot be earlier than the from date.'],
      ['vi', 'Ngày kết thúc không được trước ngày bắt đầu.'],
    ])('rejects a from_date after to_date in %s', async (language, message) => {
      const response = await list(
        { from_date: '2026-12-22', to_date: '2026-12-20' },
        { language },
      ).expect(400);
      expect(response.body.message).toEqual([message]);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [{ page: 0 }, 'Page must be a whole number of 1 or more.'],
      [{ page: 'abc' }, 'Page must be a whole number of 1 or more.'],
      [{ limit: 101 }, 'Limit must be a whole number from 1 to 100.'],
      [{ limit: -1 }, 'Limit must be a whole number from 1 to 100.'],
      [
        { sort_by: 'pet_id' },
        'Sort by must be one of appointment_date, created_at, status.',
      ],
      [{ sort_order: 'down' }, 'Sort order must be one of ASC, DESC.'],
      [
        { status: 'APPROVED' },
        'Status must be one of PENDING, CONFIRMED, REJECTED, CANCELLED, COMPLETED.',
      ],
      [{ clinic_id: 'not-a-uuid' }, 'Select a valid clinic.'],
      [{ pet_id: 'not-a-uuid' }, 'Select a valid pet.'],
      [
        { from_date: '2026-02-30' },
        'Enter a valid from date in YYYY-MM-DD format.',
      ],
      [
        { to_date: '20/12/2026' },
        'Enter a valid to date in YYYY-MM-DD format.',
      ],
      [
        { requested_by: OTHER_CUSTOMER_ID },
        'Query parameter requested_by is not allowed.',
      ],
    ])(
      'returns 400 with one localized message for %o',
      async (query, message) => {
        const response = await list(query).expect(400);
        expect(response.body.message).toEqual([message]);
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('translates query errors into Vietnamese', async () => {
      const response = await list(
        { status: 'APPROVED' },
        { language: 'vi' },
      ).expect(400);
      expect(response.body.message).toEqual([
        'Trạng thái phải là một trong các giá trị PENDING, CONFIRMED, REJECTED, CANCELLED, COMPLETED.',
      ]);
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .get('/api/appointments')
        .set('Accept-Language', language)
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
    });

    it.each([
      ['en', 'Your account does not have a role that can view appointments.'],
      ['vi', 'Tài khoản của bạn không có vai trò được xem lịch hẹn.'],
    ])(
      'returns 403 for an account without an appointment role in %s',
      async (language, message) => {
        const response = await list({}, { role: 'GUEST', language }).expect(
          403,
        );
        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );
  });

  describe('GET /api/appointments/:id', () => {
    const APPOINTMENT_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';
    const OTHER_APPOINTMENT_ID = '7a2d3e4f-5c6b-4d7a-9e8f-0a1b2c3d4e5f';
    const MISSING_ID = '8b3e4f5a-6d7c-4e8b-8f9a-1b2c3d4e5f6a';

    beforeEach(() => {
      stored = [
        {
          ...appointment(APPOINTMENT_ID, {
            pet_id: PET_ID,
            clinic_id: CLINIC_ID,
            requested_by: CUSTOMER_ID,
            appointment_date: '2026-12-20',
            status: AppointmentStatusEnum.CONFIRMED,
            created_at: '2026-12-18T08:00:00.000Z',
          }),
          symptoms: 'Scratching its ear.',
          reviewed_by: CLINIC_ADMIN_ID,
          reviewed_at: new Date('2026-12-18T09:30:00.000Z'),
        },
        appointment(OTHER_APPOINTMENT_ID, {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: '2026-12-21',
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
    });

    const details = (
      id: string,
      {
        sub = CUSTOMER_ID,
        role = RoleEnum.CUSTOMER as string | string[],
        language = 'en',
      } = {},
    ) =>
      request(app.getHttpServer())
        .get(`/api/appointments/${id}`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);

    it('returns the standard appointment object with its related data', async () => {
      const response = await details(APPOINTMENT_ID).expect(200);
      expect(response.body).toMatchObject({ code: 200, message: 'Success' });
      expect(response.body.data).toEqual({
        id: APPOINTMENT_ID,
        status: 'CONFIRMED',
        appointment_date: '2026-12-20',
        symptoms: 'Scratching its ear.',
        notes: null,
        service_name_snapshot: 'General Check-up',
        service_price_snapshot: 200000,
        service_duration_snapshot: 30,
        rejection_reason: null,
        cancellation_reason: null,
        reviewed_at: '2026-12-18T09:30:00.000Z',
        created_at: '2026-12-18T08:00:00.000Z',
        updated_at: '2026-12-18T08:00:00.000Z',
        pet: { id: PET_ID, name: 'Milo', species: 'Dog' },
        clinic: { id: CLINIC_ID, name: 'Sunrise Pet Clinic' },
        clinic_service: { id: SERVICE_ID, name: 'General Check-up' },
        requested_by: { id: CUSTOMER_ID, full_name: 'Alice' },
        reviewed_by: { id: CLINIC_ADMIN_ID, full_name: 'Dr. Bob' },
      });
    });

    it.each([
      ['the owner', CUSTOMER_ID, RoleEnum.CUSTOMER],
      ['a clinic admin of the clinic', CLINIC_ADMIN_ID, RoleEnum.CLINIC_ADMIN],
      ['an admin', ADMIN_ID, RoleEnum.ADMIN],
    ])('shows the appointment to %s', async (_case, sub, role) => {
      const response = await details(APPOINTMENT_ID, { sub, role }).expect(200);
      expect(response.body.data.id).toBe(APPOINTMENT_ID);
    });

    it.each([
      ['another customer', OTHER_CUSTOMER_ID, RoleEnum.CUSTOMER],
      [
        'a clinic admin of another clinic',
        OTHER_CLINIC_ADMIN_ID,
        RoleEnum.CLINIC_ADMIN,
      ],
    ])(
      'answers %s exactly as if the appointment did not exist',
      async (_case, sub, role) => {
        const outOfScope = await details(APPOINTMENT_ID, { sub, role }).expect(
          404,
        );
        const missing = await details(MISSING_ID, { sub, role }).expect(404);
        expect(outOfScope.body.message).toBe('Appointment not found.');
        expect(outOfScope.body).toEqual(missing.body);
      },
    );

    it('hides the appointment from a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      await details(APPOINTMENT_ID, {
        sub: CLINIC_ADMIN_ID,
        role: RoleEnum.CLINIC_ADMIN,
      }).expect(404);
    });

    it('returns 404 to an admin for an id that does not exist, in Vietnamese', async () => {
      const response = await details(MISSING_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
        language: 'vi',
      }).expect(404);
      expect(response.body.message).toBe('Không tìm thấy lịch hẹn.');
    });

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await details('not-a-uuid', { language }).expect(400);
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .get(`/api/appointments/${APPOINTMENT_ID}`)
        .set('Accept-Language', language)
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
    });

    it.each([
      [
        'en',
        'Your account does not have a role that can view this appointment.',
      ],
      ['vi', 'Tài khoản của bạn không có vai trò được xem lịch hẹn này.'],
    ])(
      'returns 403 for an account without an appointment role in %s',
      async (language, message) => {
        const response = await details(APPOINTMENT_ID, {
          role: 'GUEST',
          language,
        }).expect(403);
        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );
  });

  describe('GET /api/appointments/:id/status-history', () => {
    const APPOINTMENT_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';
    const OTHER_APPOINTMENT_ID = '7a2d3e4f-5c6b-4d7a-9e8f-0a1b2c3d4e5f';
    const MISSING_ID = '8b3e4f5a-6d7c-4e8b-8f9a-1b2c3d4e5f6a';
    const CREATED_ROW_ID = '1b5e6c7d-8a9b-4c0d-9e1f-2a3b4c5d6e7f';
    const CONFIRMED_ROW_ID = '2c6f7d8e-9b0c-4d1e-8f2a-3b4c5d6e7f80';
    const CANCELLED_ROW_ID = '3d7a8e9f-0c1d-4e2f-9a3b-4c5d6e7f8091';

    const historyRow = (
      id: string,
      appointmentId: string,
      fields: {
        changed_by: string;
        old_status: AppointmentStatusEnum | null;
        new_status: AppointmentStatusEnum;
        reason?: string | null;
        created_at: string;
      },
    ) => ({
      id,
      appointment_id: appointmentId,
      reason: null,
      ...fields,
      created_at: new Date(fields.created_at),
    });

    beforeEach(() => {
      stored = [
        appointment(APPOINTMENT_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: '2026-12-22',
          status: AppointmentStatusEnum.CANCELLED,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        appointment(OTHER_APPOINTMENT_ID, {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: '2026-12-23',
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
      // Stored out of order, so the endpoint has to sort them.
      histories = [
        historyRow(CANCELLED_ROW_ID, APPOINTMENT_ID, {
          changed_by: CUSTOMER_ID,
          old_status: AppointmentStatusEnum.CONFIRMED,
          new_status: AppointmentStatusEnum.CANCELLED,
          reason: 'My pet is better now.',
          created_at: '2026-12-19T15:00:00.000Z',
        }),
        historyRow(
          '9f0a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b2c',
          OTHER_APPOINTMENT_ID,
          {
            changed_by: OTHER_CUSTOMER_ID,
            old_status: null,
            new_status: AppointmentStatusEnum.PENDING,
            created_at: '2026-12-18T10:00:00.000Z',
          },
        ),
        historyRow(CREATED_ROW_ID, APPOINTMENT_ID, {
          changed_by: CUSTOMER_ID,
          old_status: null,
          new_status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        historyRow(CONFIRMED_ROW_ID, APPOINTMENT_ID, {
          changed_by: CLINIC_ADMIN_ID,
          old_status: AppointmentStatusEnum.PENDING,
          new_status: AppointmentStatusEnum.CONFIRMED,
          created_at: '2026-12-18T09:30:00.000Z',
        }),
      ];
    });

    const statusHistory = (
      id: string,
      {
        sub = CUSTOMER_ID,
        role = RoleEnum.CUSTOMER as string | string[],
        language = 'en',
      } = {},
    ) =>
      request(app.getHttpServer())
        .get(`/api/appointments/${id}/status-history`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);

    it('returns the status changes oldest first, starting with null -> PENDING', async () => {
      const response = await statusHistory(APPOINTMENT_ID).expect(200);

      expect(response.body).toMatchObject({ code: 200, message: 'Success' });
      expect(response.body.data).toEqual([
        {
          id: CREATED_ROW_ID,
          old_status: null,
          new_status: 'PENDING',
          reason: null,
          changed_by: { id: CUSTOMER_ID, full_name: 'Alice' },
          created_at: '2026-12-18T08:00:00.000Z',
        },
        {
          id: CONFIRMED_ROW_ID,
          old_status: 'PENDING',
          new_status: 'CONFIRMED',
          reason: null,
          changed_by: { id: CLINIC_ADMIN_ID, full_name: 'Dr. Bob' },
          created_at: '2026-12-18T09:30:00.000Z',
        },
        {
          id: CANCELLED_ROW_ID,
          old_status: 'CONFIRMED',
          new_status: 'CANCELLED',
          reason: 'My pet is better now.',
          changed_by: { id: CUSTOMER_ID, full_name: 'Alice' },
          created_at: '2026-12-19T15:00:00.000Z',
        },
      ]);
    });

    it('asks for created_at then id ascending, only for this appointment, with deleted users', async () => {
      await statusHistory(APPOINTMENT_ID).expect(200);

      expect(findHistories).toHaveBeenCalledTimes(1);
      expect(findHistories).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { appointment_id: APPOINTMENT_ID },
          order: { created_at: 'ASC', id: 'ASC' },
          withDeleted: true,
        }),
      );
    });

    it('orders rows written in the same instant by id', async () => {
      for (const row of histories) {
        row.created_at = new Date('2026-12-18T08:00:00.000Z');
      }

      const response = await statusHistory(APPOINTMENT_ID).expect(200);

      expect(response.body.data.map((row: { id: string }) => row.id)).toEqual([
        CREATED_ROW_ID,
        CONFIRMED_ROW_ID,
        CANCELLED_ROW_ID,
      ]);
    });

    it('returns only the creation row for a new appointment', async () => {
      const response = await statusHistory(OTHER_APPOINTMENT_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
      }).expect(200);

      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0]).toMatchObject({
        old_status: null,
        new_status: 'PENDING',
      });
    });

    it.each([
      ['the owner', CUSTOMER_ID, RoleEnum.CUSTOMER],
      ['a clinic admin of the clinic', CLINIC_ADMIN_ID, RoleEnum.CLINIC_ADMIN],
      ['an admin', ADMIN_ID, RoleEnum.ADMIN],
    ])('shows the history to %s', async (_case, sub, role) => {
      const response = await statusHistory(APPOINTMENT_ID, {
        sub,
        role,
      }).expect(200);
      expect(response.body.data).toHaveLength(3);
    });

    it.each([
      ['another customer', OTHER_CUSTOMER_ID, RoleEnum.CUSTOMER],
      [
        'a clinic admin of another clinic',
        OTHER_CLINIC_ADMIN_ID,
        RoleEnum.CLINIC_ADMIN,
      ],
    ])(
      'answers %s exactly as if the appointment did not exist',
      async (_case, sub, role) => {
        const outOfScope = await statusHistory(APPOINTMENT_ID, {
          sub,
          role,
        }).expect(404);
        const missing = await statusHistory(MISSING_ID, { sub, role }).expect(
          404,
        );

        expect(outOfScope.body.message).toBe('Appointment not found.');
        expect(outOfScope.body).toEqual(missing.body);
        expect(findHistories).not.toHaveBeenCalled();
      },
    );

    it('hides the history from a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      await statusHistory(APPOINTMENT_ID, {
        sub: CLINIC_ADMIN_ID,
        role: RoleEnum.CLINIC_ADMIN,
      }).expect(404);
      expect(findHistories).not.toHaveBeenCalled();
    });

    it('returns 404 to an admin for an id that does not exist, in Vietnamese', async () => {
      const response = await statusHistory(MISSING_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
        language: 'vi',
      }).expect(404);
      expect(response.body.message).toBe('Không tìm thấy lịch hẹn.');
    });

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await statusHistory('not-a-uuid', { language }).expect(
        400,
      );
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
      expect(findHistories).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .get(`/api/appointments/${APPOINTMENT_ID}/status-history`)
        .set('Accept-Language', language)
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
      expect(findHistories).not.toHaveBeenCalled();
    });

    it.each([
      [
        'en',
        'Your account does not have a role that can view this appointment.',
      ],
      ['vi', 'Tài khoản của bạn không có vai trò được xem lịch hẹn này.'],
    ])(
      'returns 403 for an account without an appointment role in %s',
      async (language, message) => {
        const response = await statusHistory(APPOINTMENT_ID, {
          role: 'GUEST',
          language,
        }).expect(403);
        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expect(findHistories).not.toHaveBeenCalled();
      },
    );

    it('lists the rows the transition service writes, after approve and cancel', async () => {
      histories = [];
      stored = [
        appointment(APPOINTMENT_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: tomorrow,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
      ];
      await request(app.getHttpServer())
        .post(`/api/appointments/${APPOINTMENT_ID}/approve`)
        .auth(tokenFor(CLINIC_ADMIN_ID, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/appointments/${APPOINTMENT_ID}/cancel`)
        .auth(tokenFor(CUSTOMER_ID), { type: 'bearer' })
        .send({ reason: '  Travelling.  ' })
        .expect(200);
      // The database fills id and created_at; give them in insert order here.
      histories.forEach((row, index) => {
        row.id = `0000000${index}-0000-4000-8000-000000000000`;
        row.created_at = new Date(Date.UTC(2026, 11, 19, 8, index));
      });

      const response = await statusHistory(APPOINTMENT_ID).expect(200);

      expect(response.body.data).toMatchObject([
        {
          old_status: 'PENDING',
          new_status: 'CONFIRMED',
          reason: null,
          changed_by: { id: CLINIC_ADMIN_ID, full_name: 'Dr. Bob' },
        },
        {
          old_status: 'CONFIRMED',
          new_status: 'CANCELLED',
          reason: 'Travelling.',
          changed_by: { id: CUSTOMER_ID, full_name: 'Alice' },
        },
      ]);
    });
  });

  describe('PATCH /api/appointments/:id', () => {
    const PENDING_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
    const SAME_PET_OTHER_DAY_ID = '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a';
    const OTHERS_ID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
    const MISSING_ID = '6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c';
    const SECOND_PET_ID = 'c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f';
    const DENTAL_ID = 'd3e4f5a6-b7c8-4d9e-8f0a-1b2c3d4e5f6a';
    const RETIRED_ID = 'e4f5a6b7-c8d9-4e0f-9a1b-2c3d4e5f6a7b';

    const inDays = (days: number) =>
      todayInAppTimezone(new Date(Date.now() + days * DAY_MS));
    const BOOKED_DATE = inDays(5);
    const OTHER_BOOKED_DATE = inDays(6);

    beforeEach(() => {
      pets.push({ id: SECOND_PET_ID, owner_user_id: CUSTOMER_ID });
      services.push(
        {
          id: DENTAL_ID,
          clinic_id: CLINIC_ID,
          name: 'Dental Cleaning',
          price: '450000.00',
          duration_minutes: 45,
          is_active: true,
        },
        {
          id: RETIRED_ID,
          clinic_id: CLINIC_ID,
          name: 'Old Package',
          price: '100000.00',
          duration_minutes: 15,
          is_active: false,
        },
      );
      stored = [
        appointment(PENDING_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: BOOKED_DATE,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        appointment(SAME_PET_OTHER_DAY_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: OTHER_BOOKED_DATE,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T09:00:00.000Z',
        }),
        appointment(OTHERS_ID, {
          pet_id: OTHER_PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: BOOKED_DATE,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
    });

    const update = (
      id: string,
      body: object,
      {
        sub = CUSTOMER_ID,
        role = RoleEnum.CUSTOMER as string | string[],
        language = 'en',
      } = {},
    ) =>
      request(app.getHttpServer())
        .patch(`/api/appointments/${id}`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language)
        .send(body);

    const row = (id: string) => stored.find((a) => a.id === id)!;
    const snapshotOf = (id: string) => ({ ...row(id) });

    it('changes the sent fields, keeps the others and returns the appointment', async () => {
      const response = await update(PENDING_ID, {
        pet_id: SECOND_PET_ID,
        appointment_date: tomorrow,
        symptoms: '  Ho khan.  ',
        notes: 'Muốn khám buổi chiều.',
      }).expect(200);

      expect(response.body.data).toMatchObject({
        id: PENDING_ID,
        status: 'PENDING',
        appointment_date: tomorrow,
        symptoms: 'Ho khan.',
        notes: 'Muốn khám buổi chiều.',
        service_name_snapshot: 'General Check-up',
        service_price_snapshot: 200000,
        service_duration_snapshot: 30,
        clinic: { id: CLINIC_ID },
        clinic_service: { id: SERVICE_ID },
      });
      expect(row(PENDING_ID)).toMatchObject({
        pet_id: SECOND_PET_ID,
        clinic_id: CLINIC_ID,
        clinic_service_id: SERVICE_ID,
        requested_by: CUSTOMER_ID,
        appointment_date: tomorrow,
        status: AppointmentStatusEnum.PENDING,
      });
    });

    it('writes no status history and runs no afterCommit hook', async () => {
      await update(PENDING_ID, { notes: 'Đổi giờ.' }).expect(200);
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    });

    it('accepts today as the new date', async () => {
      await update(PENDING_ID, { appointment_date: today }).expect(200);
      expect(row(PENDING_ID).appointment_date).toBe(today);
    });

    it('takes a new snapshot of name, price and duration when the service changes', async () => {
      const response = await update(PENDING_ID, {
        clinic_service_id: DENTAL_ID,
      }).expect(200);

      expect(row(PENDING_ID)).toMatchObject({
        clinic_service_id: DENTAL_ID,
        service_name_snapshot: 'Dental Cleaning',
        service_price_snapshot: '450000.00',
        service_duration_snapshot: 45,
      });
      expect(response.body.data).toMatchObject({
        clinic_service: { id: DENTAL_ID, name: 'Dental Cleaning' },
        service_name_snapshot: 'Dental Cleaning',
        service_price_snapshot: 450000,
        service_duration_snapshot: 45,
      });
    });

    it('keeps the old snapshot when the current service is sent again', async () => {
      // The clinic raised the price after the booking; resending the same
      // service must not move the customer to the new price.
      services[0].price = '999000.00';
      await update(PENDING_ID, {
        clinic_service_id: SERVICE_ID,
        notes: 'x',
      }).expect(200);

      expect(row(PENDING_ID).service_price_snapshot).toBe('200000.00');
      expect(manager.findOne).not.toHaveBeenCalledWith(
        ClinicServiceEntity,
        expect.anything(),
      );
    });

    it('looks the new service up in the appointment’s clinic with a shared lock', async () => {
      await update(PENDING_ID, { clinic_service_id: DENTAL_ID }).expect(200);
      expect(manager.findOne).toHaveBeenCalledWith(ClinicServiceEntity, {
        where: { id: DENTAL_ID, clinic_id: CLINIC_ID },
        lock: { mode: 'pessimistic_read' },
      });
    });

    it.each([
      ['null', null],
      ['an empty string', ''],
      ['whitespace', '   '],
    ])('clears symptoms and notes sent as %s', async (_label, value) => {
      row(PENDING_ID).symptoms = 'Ho.';
      row(PENDING_ID).notes = 'Sáng.';
      await update(PENDING_ID, { symptoms: value, notes: value }).expect(200);
      expect(row(PENDING_ID)).toMatchObject({ symptoms: null, notes: null });
    });

    it.each(['inactive', 'soft-deleted'])(
      'returns 422 CLINIC_INACTIVE at a clinic that is %s and changes nothing',
      async (state) => {
        closeClinic(state);
        const before = { ...stored[0] };
        const response = await update(PENDING_ID, {
          notes: 'Đổi giờ.',
        }).expect(422);

        expect(response.body).toMatchObject({
          statusCode: 422,
          message:
            'This clinic is inactive or has been deleted, so its appointments can only be cancelled.',
          error: 'CLINIC_INACTIVE',
        });
        expect(stored[0]).toEqual(before);
        expect(histories).toEqual([]);
        expect(afterCommit).not.toHaveBeenCalled();
      },
    );

    it('returns the appointment unchanged for an empty body', async () => {
      const before = snapshotOf(PENDING_ID);
      const response = await update(PENDING_ID, {}).expect(200);
      expect(response.body.data.id).toBe(PENDING_ID);
      expect(row(PENDING_ID)).toEqual(before);
      expect(manager.createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['clinic_id', OTHER_CLINIC_ID],
      ['status', 'CONFIRMED'],
      ['requested_by', OTHER_CUSTOMER_ID],
      ['reviewed_by', ADMIN_ID],
      ['rejection_reason', 'x'],
      ['service_price_snapshot', 1],
    ])('refuses %s with 400 and changes nothing', async (field, value) => {
      const before = snapshotOf(PENDING_ID);
      const response = await update(PENDING_ID, {
        notes: 'x',
        [field]: value,
      }).expect(400);

      expect(response.body.message).toEqual(
        expect.arrayContaining([`Field ${field} is not allowed.`]),
      );
      expect(row(PENDING_ID)).toEqual(before);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('refuses a forbidden field in Vietnamese', async () => {
      const response = await update(
        PENDING_ID,
        { clinic_id: OTHER_CLINIC_ID },
        { language: 'vi' },
      ).expect(400);
      expect(response.body.message).toEqual(
        expect.arrayContaining(['Trường clinic_id không được phép gửi.']),
      );
    });

    it.each([
      ['pet_id', null, 'Select a valid pet.'],
      ['pet_id', 'not-a-uuid', 'Select a valid pet.'],
      ['clinic_service_id', null, 'Select a valid clinic service.'],
      [
        'appointment_date',
        null,
        'Enter a valid appointment date in YYYY-MM-DD format that is today or later.',
      ],
      [
        'appointment_date',
        '2026-02-30',
        'Enter a valid appointment date in YYYY-MM-DD format that is today or later.',
      ],
      ['symptoms', 42, 'Symptoms must be text of at most 1000 characters.'],
      [
        'notes',
        'x'.repeat(1001),
        'Notes must be text of at most 1000 characters.',
      ],
    ])('returns 400 for %s = %j', async (field, value, message) => {
      const before = snapshotOf(PENDING_ID);
      const response = await update(PENDING_ID, { [field]: value }).expect(400);
      expect(response.body.message).toEqual(expect.arrayContaining([message]));
      expect(row(PENDING_ID)).toEqual(before);
    });

    it('returns 400 for a past date', async () => {
      const response = await update(PENDING_ID, {
        appointment_date: yesterday,
      }).expect(400);
      expect(response.body.message).toEqual([
        'Enter a valid appointment date in YYYY-MM-DD format that is today or later.',
      ]);
      expect(row(PENDING_ID).appointment_date).toBe(BOOKED_DATE);
    });

    it.each([
      ['en', 'Appointment not found.'],
      ['vi', 'Không tìm thấy lịch hẹn.'],
    ])(
      "answers another customer's request exactly like a missing one, in %s",
      async (language, message) => {
        const before = snapshotOf(OTHERS_ID);
        const theirs = await update(
          OTHERS_ID,
          { notes: 'x' },
          { language },
        ).expect(404);
        const missing = await update(
          MISSING_ID,
          { notes: 'x' },
          { language },
        ).expect(404);

        expect(theirs.body).toEqual(missing.body);
        expect(theirs.body.message).toBe(message);
        expect(row(OTHERS_ID)).toEqual(before);
        expect(transaction).not.toHaveBeenCalled();
      },
    );

    it('does not let a customer who is also a clinic admin edit someone else’s request at their clinic', async () => {
      const before = snapshotOf(OTHERS_ID);
      await update(
        OTHERS_ID,
        { notes: 'x' },
        { role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN] },
      ).expect(404);
      clinicAdmins.push({ user_id: CUSTOMER_ID, clinic_id: CLINIC_ID });
      await update(
        OTHERS_ID,
        { notes: 'x' },
        { role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN] },
      ).expect(404);
      expect(row(OTHERS_ID)).toEqual(before);
    });

    it.each([
      AppointmentStatusEnum.CONFIRMED,
      AppointmentStatusEnum.REJECTED,
      AppointmentStatusEnum.CANCELLED,
      AppointmentStatusEnum.COMPLETED,
    ])(
      'returns 409 APPOINTMENT_NOT_PENDING for a %s request',
      async (status) => {
        row(PENDING_ID).status = status;
        const before = snapshotOf(PENDING_ID);
        const response = await update(PENDING_ID, { notes: 'x' }).expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          message: 'Only a pending appointment request can be changed.',
          error: 'APPOINTMENT_NOT_PENDING',
        });
        expect(row(PENDING_ID)).toEqual(before);
      },
    );

    it('returns 409 for a request that is no longer pending even with an empty body', async () => {
      row(PENDING_ID).status = AppointmentStatusEnum.CONFIRMED;
      await update(PENDING_ID, {}).expect(409);
    });

    it('returns the 409 message in Vietnamese', async () => {
      row(PENDING_ID).status = AppointmentStatusEnum.CONFIRMED;
      const response = await update(
        PENDING_ID,
        { notes: 'x' },
        { language: 'vi' },
      ).expect(409);
      expect(response.body.message).toBe(
        'Chỉ sửa được yêu cầu đặt lịch đang chờ duyệt.',
      );
    });

    it('returns 409 and keeps the approval when the clinic approves after the request was read', async () => {
      // The update reads PENDING, then a concurrent approve commits before its
      // UPDATE. Only the first read of the appointment is intercepted; every
      // other lookup (service, or any table read before it) runs as usual.
      const readRow = manager.findOne.getMockImplementation()!;
      let intercepted = false;
      manager.findOne.mockImplementation((target, options) => {
        if (target !== AppointmentEntity || intercepted) {
          return readRow(target, options);
        }
        intercepted = true;
        const read = { ...row(PENDING_ID) };
        Object.assign(row(PENDING_ID), {
          status: AppointmentStatusEnum.CONFIRMED,
          reviewed_by: CLINIC_ADMIN_ID,
        });
        return Promise.resolve(read);
      });

      // beforeEach only clears calls, so the original lookup is put back here.
      let response: request.Response;
      try {
        response = await update(PENDING_ID, {
          clinic_service_id: DENTAL_ID,
          appointment_date: tomorrow,
        }).expect(409);
      } finally {
        manager.findOne.mockImplementation(readRow);
      }

      expect(intercepted).toBe(true);
      expect(response.body.error).toBe('APPOINTMENT_NOT_PENDING');
      expect(row(PENDING_ID)).toMatchObject({
        status: AppointmentStatusEnum.CONFIRMED,
        reviewed_by: CLINIC_ADMIN_ID,
        clinic_service_id: SERVICE_ID,
        service_name_snapshot: 'General Check-up',
        appointment_date: BOOKED_DATE,
      });
    });

    it('lets the clinic approve the edited request afterwards', async () => {
      await update(PENDING_ID, { clinic_service_id: DENTAL_ID }).expect(200);
      const approved = await request(app.getHttpServer())
        .post(`/api/appointments/${PENDING_ID}/approve`)
        .auth(tokenFor(CLINIC_ADMIN_ID, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .expect(200);
      expect(approved.body.data).toMatchObject({
        status: 'CONFIRMED',
        service_name_snapshot: 'Dental Cleaning',
      });
    });

    it("returns 404 for another customer's pet and for a soft-deleted pet", async () => {
      const before = snapshotOf(PENDING_ID);
      const theirs = await update(PENDING_ID, { pet_id: OTHER_PET_ID }).expect(
        404,
      );
      expect(theirs.body.message).toBe('Pet not found.');

      pets.find((p) => p.id === SECOND_PET_ID)!.deleted_at = new Date();
      await update(PENDING_ID, { pet_id: SECOND_PET_ID }).expect(404);
      expect(row(PENDING_ID)).toEqual(before);
    });

    it('does not check the pet again when the current pet is sent back', async () => {
      // The pet was soft-deleted after the booking; editing the notes still works.
      pets.find((p) => p.id === PET_ID)!.deleted_at = new Date();
      await update(PENDING_ID, { pet_id: PET_ID, notes: 'Sáng.' }).expect(200);

      expect(row(PENDING_ID)).toMatchObject({ pet_id: PET_ID, notes: 'Sáng.' });
      expect(manager.exists).not.toHaveBeenCalledWith(
        PetEntity,
        expect.anything(),
      );
    });

    it.each([
      ['of another clinic', OTHER_CLINIC_SERVICE_ID],
      ['that does not exist', '0f1e2d3c-4b5a-4968-8776-655443322110'],
    ])(
      'returns 422 SERVICE_NOT_IN_CLINIC for a service %s',
      async (_label, serviceId) => {
        const before = snapshotOf(PENDING_ID);
        const response = await update(PENDING_ID, {
          clinic_service_id: serviceId,
        }).expect(422);
        expect(response.body).toMatchObject({
          message: 'The selected service is not offered by this clinic.',
          error: 'SERVICE_NOT_IN_CLINIC',
        });
        expect(row(PENDING_ID)).toEqual(before);
      },
    );

    it('returns 422 SERVICE_INACTIVE for an inactive service, in Vietnamese', async () => {
      const response = await update(
        PENDING_ID,
        { clinic_service_id: RETIRED_ID },
        { language: 'vi' },
      ).expect(422);
      expect(response.body).toMatchObject({
        message: 'Dịch vụ đã chọn hiện không còn cung cấp.',
        error: 'SERVICE_INACTIVE',
      });
      expect(row(PENDING_ID).clinic_service_id).toBe(SERVICE_ID);
    });

    it('returns 409 APPOINTMENT_DUPLICATE when the new date clashes with another active request of the pet', async () => {
      const before = snapshotOf(PENDING_ID);
      const response = await update(PENDING_ID, {
        appointment_date: OTHER_BOOKED_DATE,
      }).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_DUPLICATE');
      expect(row(PENDING_ID)).toEqual(before);
    });

    it('returns 409 APPOINTMENT_DUPLICATE when the new pet already has an active request that day', async () => {
      stored.push(
        appointment('7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', {
          pet_id: SECOND_PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: BOOKED_DATE,
          status: AppointmentStatusEnum.CONFIRMED,
          created_at: '2026-12-18T11:00:00.000Z',
        }),
      );
      await update(PENDING_ID, { pet_id: SECOND_PET_ID }).expect(409);
      expect(row(PENDING_ID).pet_id).toBe(PET_ID);
    });

    it('does not count the request itself or an inactive one as a duplicate', async () => {
      await update(PENDING_ID, {
        pet_id: PET_ID,
        appointment_date: BOOKED_DATE,
      }).expect(200);

      row(SAME_PET_OTHER_DAY_ID).status = AppointmentStatusEnum.CANCELLED;
      await update(PENDING_ID, { appointment_date: OTHER_BOOKED_DATE }).expect(
        200,
      );
      expect(row(PENDING_ID).appointment_date).toBe(OTHER_BOOKED_DATE);
    });

    it('excludes this request from the duplicate pre-check by id', async () => {
      await update(PENDING_ID, { appointment_date: tomorrow }).expect(200);
      const call = manager.exists.mock.calls.find(
        ([target]) => target === AppointmentEntity,
      )!;
      const where = (call[1] as FindOneOptions<AppointmentEntity>)
        .where as Record<string, unknown>;
      expect(where).toMatchObject({
        pet_id: PET_ID,
        clinic_id: CLINIC_ID,
        appointment_date: tomorrow,
      });
      expect(where.id).toBeInstanceOf(FindOperator);
      expect(where.id).toMatchObject({ type: 'not', value: PENDING_ID });
    });

    it('returns 409 APPOINTMENT_DUPLICATE when the unique index catches a concurrent request', async () => {
      skipDuplicatePrecheck = true;
      const response = await update(PENDING_ID, {
        appointment_date: OTHER_BOOKED_DATE,
      }).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_DUPLICATE');
      expect(row(PENDING_ID).appointment_date).toBe(BOOKED_DATE);
    });

    it.each([
      [
        RoleEnum.CLINIC_ADMIN,
        CLINIC_ADMIN_ID,
        'en',
        'Only accounts with the CUSTOMER role can change an appointment request.',
      ],
      [
        RoleEnum.ADMIN,
        ADMIN_ID,
        'vi',
        'Chỉ tài khoản có vai trò CUSTOMER được sửa yêu cầu đặt lịch.',
      ],
    ])('returns 403 to %s, in %s', async (role, sub, language, message) => {
      const before = snapshotOf(PENDING_ID);
      const response = await update(
        PENDING_ID,
        { notes: 'x' },
        { sub, role, language },
      ).expect(403);
      expect(response.body).toMatchObject({ statusCode: 403, message });
      expect(row(PENDING_ID)).toEqual(before);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await update(
        'not-a-uuid',
        { notes: 'x' },
        { language },
      ).expect(400);
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const before = snapshotOf(PENDING_ID);
      const response = await request(app.getHttpServer())
        .patch(`/api/appointments/${PENDING_ID}`)
        .set('Accept-Language', language)
        .send({ notes: 'x' })
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
      expect(row(PENDING_ID)).toEqual(before);
    });
  });

  describe('POST /api/appointments/:id/approve', () => {
    const PENDING_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';
    const OTHER_CLINIC_PENDING_ID = '7a2d3e4f-5c6b-4d7a-9e8f-0a1b2c3d4e5f';
    const MISSING_ID = '8b3e4f5a-6d7c-4e8b-8f9a-1b2c3d4e5f6a';

    beforeEach(() => {
      stored = [
        appointment(PENDING_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: tomorrow,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        appointment(OTHER_CLINIC_PENDING_ID, {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: tomorrow,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
    });

    const approve = (
      id: string,
      {
        sub = CLINIC_ADMIN_ID,
        role = RoleEnum.CLINIC_ADMIN as string | string[],
        language = 'en',
      } = {},
    ) =>
      request(app.getHttpServer())
        .post(`/api/appointments/${id}/approve`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);

    const statusOf = (id: string) => stored.find((a) => a.id === id)!.status;

    it('confirms a pending appointment of the clinic admin’s clinic and returns it', async () => {
      const before = Date.now();
      const response = await approve(PENDING_ID).expect(200);

      expect(response.body).toMatchObject({ code: 200, message: 'Success' });
      expect(response.body.data).toMatchObject({
        id: PENDING_ID,
        status: 'CONFIRMED',
        reviewed_by: { id: CLINIC_ADMIN_ID, full_name: 'Dr. Bob' },
        rejection_reason: null,
        pet: { id: PET_ID, name: 'Milo', species: 'Dog' },
        clinic: { id: CLINIC_ID, name: 'Sunrise Pet Clinic' },
        requested_by: { id: CUSTOMER_ID, full_name: 'Alice' },
      });
      const reviewedAt = Date.parse(response.body.data.reviewed_at as string);
      expect(reviewedAt).toBeGreaterThanOrEqual(before);
      expect(reviewedAt).toBeLessThanOrEqual(Date.now());

      expect(stored.find((a) => a.id === PENDING_ID)).toMatchObject({
        status: AppointmentStatusEnum.CONFIRMED,
        reviewed_by: CLINIC_ADMIN_ID,
      });
      expect(statusOf(OTHER_CLINIC_PENDING_ID)).toBe(
        AppointmentStatusEnum.PENDING,
      );
    });

    it('writes one status history row and runs afterCommit once', async () => {
      await approve(PENDING_ID).expect(200);

      expect(histories).toEqual([
        {
          appointment_id: PENDING_ID,
          changed_by: CLINIC_ADMIN_ID,
          old_status: AppointmentStatusEnum.PENDING,
          new_status: AppointmentStatusEnum.CONFIRMED,
          reason: null,
        },
      ]);
      expect(afterCommit).toHaveBeenCalledTimes(1);
      expect(afterCommit).toHaveBeenCalledWith({
        appointmentId: PENDING_ID,
        fromStatus: AppointmentStatusEnum.PENDING,
        toStatus: AppointmentStatusEnum.CONFIRMED,
        changedBy: CLINIC_ADMIN_ID,
        reason: null,
      });
    });

    it('lets an admin approve an appointment of any clinic', async () => {
      const response = await approve(OTHER_CLINIC_PENDING_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
      }).expect(200);
      expect(response.body.data).toMatchObject({
        status: 'CONFIRMED',
        reviewed_by: { id: ADMIN_ID },
      });
    });

    it('answers a clinic admin of another clinic exactly as if the appointment did not exist', async () => {
      const outOfScope = await approve(OTHER_CLINIC_PENDING_ID).expect(404);
      const missing = await approve(MISSING_ID).expect(404);

      expect(outOfScope.body.message).toBe('Appointment not found.');
      expect(outOfScope.body).toEqual(missing.body);
      expect(statusOf(OTHER_CLINIC_PENDING_ID)).toBe(
        AppointmentStatusEnum.PENDING,
      );
      expect(transaction).not.toHaveBeenCalled();
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    });

    it('returns 404 to a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      await approve(PENDING_ID).expect(404);
      expect(statusOf(PENDING_ID)).toBe(AppointmentStatusEnum.PENDING);
    });

    it('does not let a clinic admin who is also a customer approve their own booking at another clinic', async () => {
      const response = await approve(OTHER_CLINIC_PENDING_ID, {
        sub: OTHER_CUSTOMER_ID,
        role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
      }).expect(404);

      expect(response.body.message).toBe('Appointment not found.');
      expect(statusOf(OTHER_CLINIC_PENDING_ID)).toBe(
        AppointmentStatusEnum.PENDING,
      );
      expect(listConditions).not.toContain(
        'appointment.requested_by = :scopeUserId',
      );
    });

    it('returns 404 to an admin for an id that does not exist, in Vietnamese', async () => {
      const response = await approve(MISSING_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
        language: 'vi',
      }).expect(404);
      expect(response.body.message).toBe('Không tìm thấy lịch hẹn.');
    });

    it.each([
      AppointmentStatusEnum.CONFIRMED,
      AppointmentStatusEnum.REJECTED,
      AppointmentStatusEnum.CANCELLED,
      AppointmentStatusEnum.COMPLETED,
    ])(
      'returns 409 for an appointment that is already %s and changes nothing',
      async (status) => {
        stored[0].status = status;
        const response = await approve(PENDING_ID).expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          message:
            "This status change is not allowed for the appointment's current status or your role.",
          error: 'APPOINTMENT_INVALID_TRANSITION',
        });
        expect(statusOf(PENDING_ID)).toBe(status);
        expect(stored[0].reviewed_by).toBeUndefined();
        expect(histories).toEqual([]);
        expect(afterCommit).not.toHaveBeenCalled();
      },
    );

    it('returns the 409 message in Vietnamese', async () => {
      stored[0].status = AppointmentStatusEnum.CONFIRMED;
      const response = await approve(PENDING_ID, { language: 'vi' }).expect(
        409,
      );
      expect(response.body.message).toBe(
        'Không thể chuyển lịch hẹn sang trạng thái này với trạng thái hiện tại hoặc vai trò của bạn.',
      );
    });

    it.each(['inactive', 'soft-deleted'])(
      'returns 422 CLINIC_INACTIVE at a clinic that is %s and changes nothing',
      async (state) => {
        closeClinic(state);
        const before = { ...stored[0] };
        const response = await approve(PENDING_ID).expect(422);

        expect(response.body).toMatchObject({
          statusCode: 422,
          message:
            'This clinic is inactive or has been deleted, so its appointments can only be cancelled.',
          error: 'CLINIC_INACTIVE',
        });
        expect(stored[0]).toEqual(before);
        expect(histories).toEqual([]);
        expect(afterCommit).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'You cannot approve an appointment you booked yourself.'],
      ['vi', 'Bạn không thể tự duyệt lịch hẹn do chính mình đặt.'],
    ])(
      'returns 422 when a clinic admin approves their own booking at their clinic (%s)',
      async (language, message) => {
        stored[0].requested_by = CLINIC_ADMIN_ID;
        const response = await approve(PENDING_ID, {
          role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
          language,
        }).expect(422);

        expect(response.body).toMatchObject({
          message,
          error: 'APPOINTMENT_SELF_APPROVAL',
        });
        expect(statusOf(PENDING_ID)).toBe(AppointmentStatusEnum.PENDING);
        expect(histories).toEqual([]);
      },
    );

    it.each([
      [
        'en',
        "This appointment's date has passed, so it can no longer be approved.",
      ],
      ['vi', 'Ngày hẹn đã qua nên không thể duyệt lịch hẹn này.'],
    ])(
      'returns 422 for an appointment whose date has passed (%s)',
      async (language, message) => {
        stored[0].appointment_date = yesterday;
        const response = await approve(PENDING_ID, { language }).expect(422);

        expect(response.body).toMatchObject({
          message,
          error: 'APPOINTMENT_DATE_PASSED',
        });
        expect(statusOf(PENDING_ID)).toBe(AppointmentStatusEnum.PENDING);
        expect(histories).toEqual([]);
      },
    );

    it('approves an appointment for today', async () => {
      stored[0].appointment_date = today;
      await approve(PENDING_ID).expect(200);
    });

    it('returns 409 when another request changed the status after it was read', async () => {
      // The transaction reads PENDING, but a concurrent reject has already committed.
      manager.findOne.mockImplementationOnce(() => {
        const row = { ...stored[0] };
        stored[0].status = AppointmentStatusEnum.REJECTED;
        return Promise.resolve(row);
      });

      const response = await approve(PENDING_ID).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_INVALID_TRANSITION');
      expect(statusOf(PENDING_ID)).toBe(AppointmentStatusEnum.REJECTED);
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    });

    it('rolls the status back when the history row cannot be written', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      manager.insert.mockRejectedValueOnce(new Error('history insert failed'));

      await approve(PENDING_ID).expect(500);
      expect(stored[0]).toMatchObject({
        status: AppointmentStatusEnum.PENDING,
      });
      expect(stored[0].reviewed_by).toBeUndefined();
      expect(afterCommit).not.toHaveBeenCalled();
    });

    it('still returns 200 when the afterCommit hook fails', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      afterCommit.mockRejectedValueOnce(new Error('notification down'));

      const response = await approve(PENDING_ID).expect(200);
      expect(response.body.data.status).toBe('CONFIRMED');
      expect(histories).toHaveLength(1);
    });

    it.each([
      [
        'en',
        'Only accounts with the ADMIN or CLINIC_ADMIN role can approve an appointment.',
      ],
      [
        'vi',
        'Chỉ tài khoản có vai trò ADMIN hoặc CLINIC_ADMIN được duyệt lịch hẹn.',
      ],
    ])(
      'returns 403 to the customer who booked it, in %s',
      async (language, message) => {
        const response = await approve(PENDING_ID, {
          sub: CUSTOMER_ID,
          role: RoleEnum.CUSTOMER,
          language,
        }).expect(403);

        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expect(statusOf(PENDING_ID)).toBe(AppointmentStatusEnum.PENDING);
      },
    );

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await approve('not-a-uuid', { language }).expect(400);
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .post(`/api/appointments/${PENDING_ID}/approve`)
        .set('Accept-Language', language)
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
      expect(statusOf(PENDING_ID)).toBe(AppointmentStatusEnum.PENDING);
    });
  });

  describe('POST /api/appointments/:id/reject', () => {
    const PENDING_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';
    const OTHER_CLINIC_PENDING_ID = '7a2d3e4f-5c6b-4d7a-9e8f-0a1b2c3d4e5f';
    const MISSING_ID = '8b3e4f5a-6d7c-4e8b-8f9a-1b2c3d4e5f6a';
    const REASON = 'The clinic is fully booked that day.';

    beforeEach(() => {
      stored = [
        appointment(PENDING_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: tomorrow,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        appointment(OTHER_CLINIC_PENDING_ID, {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: tomorrow,
          status: AppointmentStatusEnum.PENDING,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
    });

    const reject = (
      id: string,
      // null sends no body at all.
      body: object | null = { reason: REASON },
      {
        sub = CLINIC_ADMIN_ID,
        role = RoleEnum.CLINIC_ADMIN as string | string[],
        language = 'en',
      } = {},
    ) => {
      const req = request(app.getHttpServer())
        .post(`/api/appointments/${id}/reject`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);
      return body === null ? req : req.send(body);
    };

    const row = (id: string) => stored.find((a) => a.id === id)!;

    const expectUnchanged = (id: string) => {
      expect(row(id).status).toBe(AppointmentStatusEnum.PENDING);
      expect(row(id).rejection_reason).toBeUndefined();
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    };

    it('rejects a pending appointment of the clinic admin’s clinic with the trimmed reason', async () => {
      const before = Date.now();
      const response = await reject(PENDING_ID, {
        reason: `  ${REASON}  `,
      }).expect(200);

      expect(response.body).toMatchObject({ code: 200, message: 'Success' });
      expect(response.body.data).toMatchObject({
        id: PENDING_ID,
        status: 'REJECTED',
        rejection_reason: REASON,
        cancellation_reason: null,
        reviewed_by: { id: CLINIC_ADMIN_ID, full_name: 'Dr. Bob' },
        clinic: { id: CLINIC_ID, name: 'Sunrise Pet Clinic' },
        requested_by: { id: CUSTOMER_ID, full_name: 'Alice' },
      });
      const reviewedAt = Date.parse(response.body.data.reviewed_at as string);
      expect(reviewedAt).toBeGreaterThanOrEqual(before);
      expect(reviewedAt).toBeLessThanOrEqual(Date.now());
      expect(row(OTHER_CLINIC_PENDING_ID).status).toBe(
        AppointmentStatusEnum.PENDING,
      );
    });

    it('stores the reason on the appointment and on its status history row', async () => {
      await reject(PENDING_ID, { reason: `\n${REASON}\t` }).expect(200);

      expect(row(PENDING_ID)).toMatchObject({
        status: AppointmentStatusEnum.REJECTED,
        rejection_reason: REASON,
        reviewed_by: CLINIC_ADMIN_ID,
      });
      expect(histories).toEqual([
        {
          appointment_id: PENDING_ID,
          changed_by: CLINIC_ADMIN_ID,
          old_status: AppointmentStatusEnum.PENDING,
          new_status: AppointmentStatusEnum.REJECTED,
          reason: REASON,
        },
      ]);
      expect(afterCommit).toHaveBeenCalledTimes(1);
      expect(afterCommit).toHaveBeenCalledWith({
        appointmentId: PENDING_ID,
        fromStatus: AppointmentStatusEnum.PENDING,
        toStatus: AppointmentStatusEnum.REJECTED,
        changedBy: CLINIC_ADMIN_ID,
        reason: REASON,
      });
    });

    it('lets an admin reject an appointment of any clinic', async () => {
      const response = await reject(
        OTHER_CLINIC_PENDING_ID,
        { reason: REASON },
        {
          sub: ADMIN_ID,
          role: RoleEnum.ADMIN,
        },
      ).expect(200);
      expect(response.body.data).toMatchObject({
        status: 'REJECTED',
        reviewed_by: { id: ADMIN_ID },
      });
    });

    it.each([
      ['a reason of one character', 'x'],
      ['a reason of exactly 500 characters', 'x'.repeat(500)],
      ['500 characters with surrounding spaces', ` ${'x'.repeat(500)} `],
    ])('accepts %s', async (_case, reason) => {
      const response = await reject(PENDING_ID, { reason }).expect(200);
      expect(response.body.data.rejection_reason).toBe(reason.trim());
    });

    it.each([
      ['no body', null],
      ['an empty body', {}],
      ['an empty reason', { reason: '' }],
      ['a reason of only whitespace', { reason: ' \t\n ' }],
      ['a reason of 501 characters', { reason: 'x'.repeat(501) }],
      ['a null reason', { reason: null }],
      ['a reason that is not text', { reason: 123 }],
    ])('returns 400 for %s and changes nothing', async (_case, body) => {
      const response = await reject(PENDING_ID, body).expect(400);
      expect(response.body.message).toEqual([
        'Enter a rejection reason of 1 to 500 characters.',
      ]);
      expect(transaction).not.toHaveBeenCalled();
      expectUnchanged(PENDING_ID);
    });

    it.each([
      ['an appointment of another clinic', OTHER_CLINIC_PENDING_ID],
      ['an appointment that does not exist', MISSING_ID],
    ])(
      'checks the reason before the scope, so %s also gets the 400',
      async (_case, id) => {
        const response = await reject(id, { reason: '   ' }).expect(400);
        expect(response.body.message).toEqual([
          'Enter a rejection reason of 1 to 500 characters.',
        ]);
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expect(transaction).not.toHaveBeenCalled();
      },
    );

    it('returns the reason error in Vietnamese', async () => {
      const response = await reject(
        PENDING_ID,
        { reason: '   ' },
        { language: 'vi' },
      ).expect(400);
      expect(response.body.message).toEqual([
        'Vui lòng nhập lý do từ chối, từ 1 đến 500 ký tự.',
      ]);
    });

    it('refuses fields other than the reason', async () => {
      const response = await reject(PENDING_ID, {
        reason: REASON,
        status: AppointmentStatusEnum.CANCELLED,
      }).expect(400);
      expect(response.body.message).toEqual(['Field status is not allowed.']);
      expectUnchanged(PENDING_ID);
    });

    it('answers a clinic admin of another clinic exactly as if the appointment did not exist', async () => {
      const outOfScope = await reject(OTHER_CLINIC_PENDING_ID).expect(404);
      const missing = await reject(MISSING_ID).expect(404);

      expect(outOfScope.body.message).toBe('Appointment not found.');
      expect(outOfScope.body).toEqual(missing.body);
      expect(transaction).not.toHaveBeenCalled();
      expectUnchanged(OTHER_CLINIC_PENDING_ID);
    });

    it('returns 404 to a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      await reject(PENDING_ID).expect(404);
      expectUnchanged(PENDING_ID);
    });

    it('does not let a clinic admin who is also a customer reject their own booking at another clinic', async () => {
      await reject(
        OTHER_CLINIC_PENDING_ID,
        { reason: REASON },
        {
          sub: OTHER_CUSTOMER_ID,
          role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
        },
      ).expect(404);
      expectUnchanged(OTHER_CLINIC_PENDING_ID);
    });

    it.each([
      AppointmentStatusEnum.CONFIRMED,
      AppointmentStatusEnum.REJECTED,
      AppointmentStatusEnum.CANCELLED,
      AppointmentStatusEnum.COMPLETED,
    ])(
      'returns 409 for an appointment that is already %s and changes nothing',
      async (status) => {
        stored[0].status = status;
        const response = await reject(PENDING_ID).expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          error: 'APPOINTMENT_INVALID_TRANSITION',
        });
        expect(row(PENDING_ID).status).toBe(status);
        expect(row(PENDING_ID).rejection_reason).toBeUndefined();
        expect(histories).toEqual([]);
        expect(afterCommit).not.toHaveBeenCalled();
      },
    );

    it('rolls the status and reason back when the history row cannot be written', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      manager.insert.mockRejectedValueOnce(new Error('history insert failed'));

      await reject(PENDING_ID).expect(500);
      expect(row(PENDING_ID).reviewed_by).toBeUndefined();
      expectUnchanged(PENDING_ID);
    });

    it('returns 404 to an admin for an id that does not exist, in Vietnamese', async () => {
      const response = await reject(
        MISSING_ID,
        { reason: REASON },
        { sub: ADMIN_ID, role: RoleEnum.ADMIN, language: 'vi' },
      ).expect(404);
      expect(response.body.message).toBe('Không tìm thấy lịch hẹn.');
    });

    it('returns the 409 message in Vietnamese', async () => {
      stored[0].status = AppointmentStatusEnum.CONFIRMED;
      const response = await reject(
        PENDING_ID,
        { reason: REASON },
        { language: 'vi' },
      ).expect(409);
      expect(response.body.message).toBe(
        'Không thể chuyển lịch hẹn sang trạng thái này với trạng thái hiện tại hoặc vai trò của bạn.',
      );
    });

    it.each(['inactive', 'soft-deleted'])(
      'returns 422 CLINIC_INACTIVE at a clinic that is %s and changes nothing',
      async (state) => {
        closeClinic(state);
        const before = { ...stored[0] };
        const response = await reject(PENDING_ID).expect(422);

        expect(response.body).toMatchObject({
          statusCode: 422,
          message:
            'This clinic is inactive or has been deleted, so its appointments can only be cancelled.',
          error: 'CLINIC_INACTIVE',
        });
        expect(stored[0]).toEqual(before);
        expect(histories).toEqual([]);
        expect(afterCommit).not.toHaveBeenCalled();
      },
    );

    it('returns 409 when another request changed the status after it was read', async () => {
      // The transaction reads PENDING, but a concurrent approve has already committed.
      manager.findOne.mockImplementationOnce(() => {
        const current = { ...stored[0] };
        stored[0].status = AppointmentStatusEnum.CONFIRMED;
        return Promise.resolve(current);
      });

      const response = await reject(PENDING_ID).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_INVALID_TRANSITION');
      expect(row(PENDING_ID).status).toBe(AppointmentStatusEnum.CONFIRMED);
      expect(row(PENDING_ID).rejection_reason).toBeUndefined();
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    });

    it('lets only one of a concurrent approve and reject succeed', async () => {
      const [approved, rejected] = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/appointments/${PENDING_ID}/approve`)
          .auth(tokenFor(CLINIC_ADMIN_ID, RoleEnum.CLINIC_ADMIN), {
            type: 'bearer',
          }),
        reject(PENDING_ID),
      ]);

      expect([approved.status, rejected.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      const winner = approved.status === 200 ? 'CONFIRMED' : 'REJECTED';
      expect(row(PENDING_ID).status).toBe(winner);
      expect(row(PENDING_ID).rejection_reason).toBe(
        winner === 'REJECTED' ? REASON : undefined,
      );
      expect(histories).toHaveLength(1);
      expect(afterCommit).toHaveBeenCalledOnce();
    });

    it('still returns 200 when the afterCommit hook fails', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      afterCommit.mockRejectedValueOnce(new Error('notification down'));

      const response = await reject(PENDING_ID).expect(200);
      expect(response.body.data).toMatchObject({
        status: 'REJECTED',
        rejection_reason: REASON,
      });
      expect(histories).toHaveLength(1);
    });

    it.each([
      [
        'en',
        'Only accounts with the ADMIN or CLINIC_ADMIN role can reject an appointment.',
      ],
      [
        'vi',
        'Chỉ tài khoản có vai trò ADMIN hoặc CLINIC_ADMIN được từ chối lịch hẹn.',
      ],
    ])(
      'returns 403 to the customer who booked it, in %s',
      async (language, message) => {
        const response = await reject(
          PENDING_ID,
          { reason: REASON },
          { sub: CUSTOMER_ID, role: RoleEnum.CUSTOMER, language },
        ).expect(403);

        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expectUnchanged(PENDING_ID);
      },
    );

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await reject(
        'not-a-uuid',
        { reason: REASON },
        { language },
      ).expect(400);
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .post(`/api/appointments/${PENDING_ID}/reject`)
        .set('Accept-Language', language)
        .send({ reason: REASON })
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
      expectUnchanged(PENDING_ID);
    });
  });

  describe('POST /api/appointments/:id/cancel', () => {
    const PENDING_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';
    const OTHER_CLINIC_ID_APPOINTMENT = '7a2d3e4f-5c6b-4d7a-9e8f-0a1b2c3d4e5f';
    const MISSING_ID = '8b3e4f5a-6d7c-4e8b-8f9a-1b2c3d4e5f6a';
    const REASON = 'My pet has recovered.';
    const S = AppointmentStatusEnum;

    beforeEach(() => {
      stored = [
        appointment(PENDING_ID, {
          pet_id: PET_ID,
          clinic_id: CLINIC_ID,
          requested_by: CUSTOMER_ID,
          appointment_date: '2026-12-22',
          status: S.PENDING,
          created_at: '2026-12-18T08:00:00.000Z',
        }),
        appointment(OTHER_CLINIC_ID_APPOINTMENT, {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: '2026-12-23',
          status: S.CONFIRMED,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
    });

    const cancel = (
      id: string,
      // null sends no body at all.
      body: object | null = { reason: REASON },
      {
        sub = CUSTOMER_ID,
        role = RoleEnum.CUSTOMER as string | string[],
        language = 'en',
      } = {},
    ) => {
      const req = request(app.getHttpServer())
        .post(`/api/appointments/${id}/cancel`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);
      return body === null ? req : req.send(body);
    };

    const row = (id: string) => stored.find((a) => a.id === id)!;

    const expectUnchanged = (id: string, status: AppointmentStatusEnum) => {
      expect(row(id).status).toBe(status);
      expect(row(id).cancellation_reason).toBeUndefined();
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    };

    const ACTORS = {
      'the customer who booked it': {
        sub: CUSTOMER_ID,
        role: RoleEnum.CUSTOMER,
      },
      'an admin of its clinic': {
        sub: CLINIC_ADMIN_ID,
        role: RoleEnum.CLINIC_ADMIN,
      },
      'a system admin': { sub: ADMIN_ID, role: RoleEnum.ADMIN },
    } as const;
    type ActorName = keyof typeof ACTORS;

    // Written out from the agreed cancellation rules, not from ALLOWED_TRANSITIONS.
    const CAN_CANCEL: Record<ActorName, AppointmentStatusEnum[]> = {
      'the customer who booked it': [S.PENDING, S.CONFIRMED],
      'an admin of its clinic': [S.CONFIRMED],
      'a system admin': [S.PENDING, S.CONFIRMED],
    };
    const CASES = (Object.keys(ACTORS) as ActorName[]).flatMap((actor) =>
      Object.values(S).map((status) => ({
        actor,
        status,
        allowed: CAN_CANCEL[actor].includes(status),
      })),
    );

    it.each(CASES.filter((c) => c.allowed))(
      '$actor may cancel a $status appointment',
      async ({ actor, status }) => {
        stored[0].status = status;
        const { sub, role } = ACTORS[actor];

        const response = await cancel(
          PENDING_ID,
          { reason: REASON },
          {
            sub,
            role,
          },
        ).expect(200);

        expect(response.body).toMatchObject({ code: 200, message: 'Success' });
        expect(response.body.data).toMatchObject({
          id: PENDING_ID,
          status: 'CANCELLED',
          cancellation_reason: REASON,
          rejection_reason: null,
          reviewed_by: null,
        });
        expect(histories).toEqual([
          {
            appointment_id: PENDING_ID,
            changed_by: sub,
            old_status: status,
            new_status: S.CANCELLED,
            reason: REASON,
          },
        ]);
        expect(afterCommit).toHaveBeenCalledExactlyOnceWith({
          appointmentId: PENDING_ID,
          fromStatus: status,
          toStatus: S.CANCELLED,
          changedBy: sub,
          reason: REASON,
        });
      },
    );

    it.each(CASES.filter((c) => !c.allowed))(
      '$actor gets 409 cancelling a $status appointment',
      async ({ actor, status }) => {
        stored[0].status = status;
        const { sub, role } = ACTORS[actor];

        const response = await cancel(
          PENDING_ID,
          { reason: REASON },
          {
            sub,
            role,
          },
        ).expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          error: 'APPOINTMENT_INVALID_TRANSITION',
        });
        expectUnchanged(PENDING_ID, status);
      },
    );

    it.each([
      ['no body', null],
      ['an empty body', {}],
      ['an empty reason', { reason: '' }],
      ['a reason of only whitespace', { reason: ' \t\n ' }],
      ['a null reason', { reason: null }],
    ])('cancels with %s and stores no reason', async (_case, body) => {
      const response = await cancel(PENDING_ID, body).expect(200);

      expect(response.body.data).toMatchObject({
        status: 'CANCELLED',
        cancellation_reason: null,
      });
      expect(histories).toEqual([
        expect.objectContaining({ new_status: S.CANCELLED, reason: null }),
      ]);
    });

    it.each([
      ['a trimmed reason', `  ${REASON}\n`, REASON],
      ['a reason of exactly 500 characters', 'x'.repeat(500), 'x'.repeat(500)],
      [
        '500 characters with surrounding spaces',
        ` ${'x'.repeat(500)} `,
        'x'.repeat(500),
      ],
    ])('accepts %s', async (_case, reason, saved) => {
      const response = await cancel(PENDING_ID, { reason }).expect(200);
      expect(response.body.data.cancellation_reason).toBe(saved);
      expect(row(PENDING_ID).cancellation_reason).toBe(saved);
    });

    it.each([
      ['a reason of 501 characters', { reason: 'x'.repeat(501) }],
      ['a reason that is not text', { reason: 123 }],
    ])('returns 400 for %s and changes nothing', async (_case, body) => {
      const response = await cancel(PENDING_ID, body).expect(400);
      expect(response.body.message).toEqual([
        'The cancellation reason must be text of at most 500 characters.',
      ]);
      expect(createQueryBuilder).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
      expectUnchanged(PENDING_ID, S.PENDING);
    });

    it('returns the reason error in Vietnamese', async () => {
      const response = await cancel(
        PENDING_ID,
        { reason: 'x'.repeat(501) },
        { language: 'vi' },
      ).expect(400);
      expect(response.body.message).toEqual([
        'Lý do hủy phải là văn bản, tối đa 500 ký tự.',
      ]);
    });

    it('refuses fields other than the reason', async () => {
      const response = await cancel(PENDING_ID, {
        reason: REASON,
        status: S.COMPLETED,
      }).expect(400);
      expect(response.body.message).toEqual(['Field status is not allowed.']);
      expectUnchanged(PENDING_ID, S.PENDING);
    });

    it('answers another customer exactly as if the appointment did not exist', async () => {
      const outOfScope = await cancel(
        PENDING_ID,
        { reason: REASON },
        {
          sub: OTHER_CUSTOMER_ID,
        },
      ).expect(404);
      const missing = await cancel(
        MISSING_ID,
        { reason: REASON },
        {
          sub: OTHER_CUSTOMER_ID,
        },
      ).expect(404);

      expect(outOfScope.body.message).toBe('Appointment not found.');
      expect(outOfScope.body).toEqual(missing.body);
      expect(transaction).not.toHaveBeenCalled();
      expectUnchanged(PENDING_ID, S.PENDING);
    });

    it('answers a clinic admin of another clinic exactly as if the appointment did not exist', async () => {
      const clinicAdmin = {
        sub: CLINIC_ADMIN_ID,
        role: RoleEnum.CLINIC_ADMIN as string,
      };
      const outOfScope = await cancel(
        OTHER_CLINIC_ID_APPOINTMENT,
        { reason: REASON },
        clinicAdmin,
      ).expect(404);
      const missing = await cancel(
        MISSING_ID,
        { reason: REASON },
        clinicAdmin,
      ).expect(404);

      expect(outOfScope.body).toEqual(missing.body);
      expect(transaction).not.toHaveBeenCalled();
      expectUnchanged(OTHER_CLINIC_ID_APPOINTMENT, S.CONFIRMED);
    });

    it('returns 404 to a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      stored[0].status = S.CONFIRMED;
      await cancel(
        PENDING_ID,
        { reason: REASON },
        {
          sub: CLINIC_ADMIN_ID,
          role: RoleEnum.CLINIC_ADMIN,
        },
      ).expect(404);
      expectUnchanged(PENDING_ID, S.CONFIRMED);
    });

    it('lets an admin cancel an appointment of any clinic', async () => {
      const response = await cancel(
        OTHER_CLINIC_ID_APPOINTMENT,
        { reason: REASON },
        { sub: ADMIN_ID, role: RoleEnum.ADMIN },
      ).expect(200);
      expect(response.body.data).toMatchObject({ status: 'CANCELLED' });
    });

    it('lets a clinic admin of another clinic cancel a pending booking they made as a customer', async () => {
      const response = await cancel(
        PENDING_ID,
        { reason: REASON },
        {
          sub: CUSTOMER_ID,
          role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
        },
      ).expect(200);
      expect(response.body.data).toMatchObject({ status: 'CANCELLED' });
    });

    it('does not let a clinic admin who is also a customer cancel someone else’s pending appointment at their clinic', async () => {
      const response = await cancel(
        PENDING_ID,
        { reason: REASON },
        {
          sub: CLINIC_ADMIN_ID,
          role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
        },
      ).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_INVALID_TRANSITION');
      expectUnchanged(PENDING_ID, S.PENDING);
    });

    it('rolls the status and reason back when the history row cannot be written', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      manager.insert.mockRejectedValueOnce(new Error('history insert failed'));

      await cancel(PENDING_ID).expect(500);
      expectUnchanged(PENDING_ID, S.PENDING);
    });

    it.each(['inactive', 'soft-deleted'])(
      'still lets the customer cancel at a clinic that is %s',
      async (state) => {
        closeClinic(state);
        await cancel(PENDING_ID).expect(200);
        expect(row(PENDING_ID).status).toBe(S.CANCELLED);
      },
    );

    it('returns 409 when another request changed the status after it was read', async () => {
      // The transaction reads PENDING, but a concurrent reject has already committed.
      manager.findOne.mockImplementationOnce(() => {
        const current = { ...stored[0] };
        stored[0].status = S.REJECTED;
        return Promise.resolve(current);
      });

      const response = await cancel(PENDING_ID).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_INVALID_TRANSITION');
      expectUnchanged(PENDING_ID, S.REJECTED);
    });

    // Approve then cancel can both succeed, since a CONFIRMED appointment can
    // still be cancelled; reject is final, so only one of reject and cancel wins.
    it('lets only one of a concurrent cancel and reject succeed', async () => {
      const [rejected, cancelled] = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/appointments/${PENDING_ID}/reject`)
          .auth(tokenFor(CLINIC_ADMIN_ID, RoleEnum.CLINIC_ADMIN), {
            type: 'bearer',
          })
          .send({ reason: 'Fully booked.' }),
        cancel(PENDING_ID),
      ]);

      expect([rejected.status, cancelled.status].sort((a, b) => a - b)).toEqual(
        [200, 409],
      );
      expect(row(PENDING_ID).status).toBe(
        rejected.status === 200 ? S.REJECTED : S.CANCELLED,
      );
      expect(histories).toHaveLength(1);
      expect(afterCommit).toHaveBeenCalledOnce();
    });

    it('still returns 200 when the afterCommit hook fails', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      afterCommit.mockRejectedValueOnce(new Error('notification down'));

      const response = await cancel(PENDING_ID).expect(200);
      expect(response.body.data).toMatchObject({ status: 'CANCELLED' });
      expect(histories).toHaveLength(1);
    });

    it('returns the 404 and 409 messages in Vietnamese', async () => {
      const missing = await cancel(
        MISSING_ID,
        { reason: REASON },
        {
          language: 'vi',
        },
      ).expect(404);
      expect(missing.body.message).toBe('Không tìm thấy lịch hẹn.');

      stored[0].status = S.COMPLETED;
      const final = await cancel(
        PENDING_ID,
        { reason: REASON },
        {
          language: 'vi',
        },
      ).expect(409);
      expect(final.body.message).toBe(
        'Không thể chuyển lịch hẹn sang trạng thái này với trạng thái hiện tại hoặc vai trò của bạn.',
      );
    });

    it.each([
      [
        'en',
        'Your account does not have a role that can cancel an appointment.',
      ],
      ['vi', 'Tài khoản của bạn không có vai trò được hủy lịch hẹn.'],
    ])(
      'returns 403 for an account without an appointment role in %s',
      async (language, message) => {
        const response = await cancel(
          PENDING_ID,
          { reason: REASON },
          {
            role: 'GUEST',
            language,
          },
        ).expect(403);

        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expectUnchanged(PENDING_ID, S.PENDING);
      },
    );

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await cancel(
        'not-a-uuid',
        { reason: REASON },
        {
          language,
        },
      ).expect(400);
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .post(`/api/appointments/${PENDING_ID}/cancel`)
        .set('Accept-Language', language)
        .send({ reason: REASON })
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
      expectUnchanged(PENDING_ID, S.PENDING);
    });
  });

  describe('POST /api/appointments/:id/complete', () => {
    const CONFIRMED_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';
    const OTHER_CLINIC_CONFIRMED_ID = '7a2d3e4f-5c6b-4d7a-9e8f-0a1b2c3d4e5f';
    const MISSING_ID = '8b3e4f5a-6d7c-4e8b-8f9a-1b2c3d4e5f6a';
    const REVIEWED_AT = new Date('2026-12-19T09:00:00.000Z');

    beforeEach(() => {
      stored = [
        {
          ...appointment(CONFIRMED_ID, {
            pet_id: PET_ID,
            clinic_id: CLINIC_ID,
            requested_by: CUSTOMER_ID,
            appointment_date: '2026-12-22',
            status: AppointmentStatusEnum.CONFIRMED,
            created_at: '2026-12-18T08:00:00.000Z',
          }),
          reviewed_by: CLINIC_ADMIN_ID,
          reviewed_at: REVIEWED_AT,
        },
        appointment(OTHER_CLINIC_CONFIRMED_ID, {
          pet_id: OTHER_PET_ID,
          clinic_id: OTHER_CLINIC_ID,
          requested_by: OTHER_CUSTOMER_ID,
          appointment_date: '2026-12-23',
          status: AppointmentStatusEnum.CONFIRMED,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
      ];
    });

    const complete = (
      id: string,
      {
        sub = CLINIC_ADMIN_ID,
        role = RoleEnum.CLINIC_ADMIN as string | string[],
        language = 'en',
      } = {},
    ) =>
      request(app.getHttpServer())
        .post(`/api/appointments/${id}/complete`)
        .auth(tokenFor(sub, role), { type: 'bearer' })
        .set('Accept-Language', language);

    const statusOf = (id: string) => stored.find((a) => a.id === id)!.status;

    const expectUnchanged = (id: string, status: AppointmentStatusEnum) => {
      expect(statusOf(id)).toBe(status);
      expect(histories).toEqual([]);
      expect(afterCommit).not.toHaveBeenCalled();
    };

    it('completes a confirmed appointment of the clinic admin’s clinic and returns it', async () => {
      const response = await complete(CONFIRMED_ID).expect(200);

      expect(response.body).toMatchObject({ code: 200, message: 'Success' });
      expect(response.body.data).toMatchObject({
        id: CONFIRMED_ID,
        status: 'COMPLETED',
        // The reviewer of the approval stays; completing is not a review.
        reviewed_by: { id: CLINIC_ADMIN_ID, full_name: 'Dr. Bob' },
        reviewed_at: REVIEWED_AT.toISOString(),
        rejection_reason: null,
        cancellation_reason: null,
        pet: { id: PET_ID, name: 'Milo', species: 'Dog' },
        clinic: { id: CLINIC_ID, name: 'Sunrise Pet Clinic' },
        requested_by: { id: CUSTOMER_ID, full_name: 'Alice' },
      });
      expect(statusOf(CONFIRMED_ID)).toBe(AppointmentStatusEnum.COMPLETED);
      expect(statusOf(OTHER_CLINIC_CONFIRMED_ID)).toBe(
        AppointmentStatusEnum.CONFIRMED,
      );
    });

    it('writes one status history row, nothing else, and runs afterCommit once', async () => {
      await complete(CONFIRMED_ID).expect(200);

      expect(histories).toEqual([
        {
          appointment_id: CONFIRMED_ID,
          changed_by: CLINIC_ADMIN_ID,
          old_status: AppointmentStatusEnum.CONFIRMED,
          new_status: AppointmentStatusEnum.COMPLETED,
          reason: null,
        },
      ]);
      // No medical record or other row is created with the completion.
      expect(manager.insert).toHaveBeenCalledExactlyOnceWith(
        AppointmentStatusHistoryEntity,
        expect.anything(),
      );
      expect(afterCommit).toHaveBeenCalledExactlyOnceWith({
        appointmentId: CONFIRMED_ID,
        fromStatus: AppointmentStatusEnum.CONFIRMED,
        toStatus: AppointmentStatusEnum.COMPLETED,
        changedBy: CLINIC_ADMIN_ID,
        reason: null,
      });
    });

    it('lets an admin complete an appointment of any clinic', async () => {
      const response = await complete(OTHER_CLINIC_CONFIRMED_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
      }).expect(200);
      expect(response.body.data).toMatchObject({
        status: 'COMPLETED',
        reviewed_by: null,
      });
      expect(histories).toMatchObject([{ changed_by: ADMIN_ID }]);
    });

    it('answers a clinic admin of another clinic exactly as if the appointment did not exist', async () => {
      const outOfScope = await complete(OTHER_CLINIC_CONFIRMED_ID).expect(404);
      const missing = await complete(MISSING_ID).expect(404);

      expect(outOfScope.body.message).toBe('Appointment not found.');
      expect(outOfScope.body).toEqual(missing.body);
      expect(transaction).not.toHaveBeenCalled();
      expectUnchanged(
        OTHER_CLINIC_CONFIRMED_ID,
        AppointmentStatusEnum.CONFIRMED,
      );
    });

    it('returns 404 to a clinic admin without an assigned clinic', async () => {
      clinicAdmins = [];
      await complete(CONFIRMED_ID).expect(404);
      expectUnchanged(CONFIRMED_ID, AppointmentStatusEnum.CONFIRMED);
    });

    it('does not let a clinic admin who is also a customer complete their own booking at another clinic', async () => {
      const response = await complete(OTHER_CLINIC_CONFIRMED_ID, {
        sub: OTHER_CUSTOMER_ID,
        role: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
      }).expect(404);

      expect(response.body.message).toBe('Appointment not found.');
      expect(listConditions).not.toContain(
        'appointment.requested_by = :scopeUserId',
      );
      expectUnchanged(
        OTHER_CLINIC_CONFIRMED_ID,
        AppointmentStatusEnum.CONFIRMED,
      );
    });

    it('returns 404 to an admin for an id that does not exist, in Vietnamese', async () => {
      const response = await complete(MISSING_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
        language: 'vi',
      }).expect(404);
      expect(response.body.message).toBe('Không tìm thấy lịch hẹn.');
    });

    it.each([
      AppointmentStatusEnum.PENDING,
      AppointmentStatusEnum.REJECTED,
      AppointmentStatusEnum.CANCELLED,
      AppointmentStatusEnum.COMPLETED,
    ])(
      'returns 409 for an appointment that is %s and changes nothing',
      async (status) => {
        stored[0].status = status;
        const response = await complete(CONFIRMED_ID).expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          message:
            "This status change is not allowed for the appointment's current status or your role.",
          error: 'APPOINTMENT_INVALID_TRANSITION',
        });
        expectUnchanged(CONFIRMED_ID, status);
      },
    );

    it('returns 409 to an admin for a pending appointment', async () => {
      stored[1].status = AppointmentStatusEnum.PENDING;
      await complete(OTHER_CLINIC_CONFIRMED_ID, {
        sub: ADMIN_ID,
        role: RoleEnum.ADMIN,
      }).expect(409);
      expectUnchanged(OTHER_CLINIC_CONFIRMED_ID, AppointmentStatusEnum.PENDING);
    });

    it('returns the 409 message in Vietnamese', async () => {
      stored[0].status = AppointmentStatusEnum.PENDING;
      const response = await complete(CONFIRMED_ID, { language: 'vi' }).expect(
        409,
      );
      expect(response.body.message).toBe(
        'Không thể chuyển lịch hẹn sang trạng thái này với trạng thái hiện tại hoặc vai trò của bạn.',
      );
    });

    it.each(['inactive', 'soft-deleted'])(
      'returns 422 CLINIC_INACTIVE at a clinic that is %s and changes nothing',
      async (state) => {
        closeClinic(state);
        const before = { ...stored[0] };
        const response = await complete(CONFIRMED_ID).expect(422);

        expect(response.body).toMatchObject({
          statusCode: 422,
          message:
            'This clinic is inactive or has been deleted, so its appointments can only be cancelled.',
          error: 'CLINIC_INACTIVE',
        });
        expect(stored[0]).toEqual(before);
        expect(histories).toEqual([]);
        expect(afterCommit).not.toHaveBeenCalled();
      },
    );

    it('returns 409 when another request changed the status after it was read', async () => {
      // The transaction reads CONFIRMED, but a concurrent cancel has already committed.
      manager.findOne.mockImplementationOnce(() => {
        const row = { ...stored[0] };
        stored[0].status = AppointmentStatusEnum.CANCELLED;
        return Promise.resolve(row);
      });

      const response = await complete(CONFIRMED_ID).expect(409);
      expect(response.body.error).toBe('APPOINTMENT_INVALID_TRANSITION');
      expectUnchanged(CONFIRMED_ID, AppointmentStatusEnum.CANCELLED);
    });

    it('lets only one of two concurrent completions succeed', async () => {
      const responses = await Promise.all([
        complete(CONFIRMED_ID),
        complete(CONFIRMED_ID, { sub: ADMIN_ID, role: RoleEnum.ADMIN }),
      ]);

      expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      expect(statusOf(CONFIRMED_ID)).toBe(AppointmentStatusEnum.COMPLETED);
      expect(histories).toHaveLength(1);
      expect(afterCommit).toHaveBeenCalledOnce();
    });

    it('rolls the status back when the history row cannot be written', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      manager.insert.mockRejectedValueOnce(new Error('history insert failed'));

      await complete(CONFIRMED_ID).expect(500);
      expect(statusOf(CONFIRMED_ID)).toBe(AppointmentStatusEnum.CONFIRMED);
      expect(afterCommit).not.toHaveBeenCalled();
    });

    it('still returns 200 when the afterCommit hook fails', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      afterCommit.mockRejectedValueOnce(new Error('notification down'));

      const response = await complete(CONFIRMED_ID).expect(200);
      expect(response.body.data.status).toBe('COMPLETED');
      expect(histories).toHaveLength(1);
    });

    it.each([
      [
        'en',
        'Only accounts with the ADMIN or CLINIC_ADMIN role can complete an appointment.',
      ],
      [
        'vi',
        'Chỉ tài khoản có vai trò ADMIN hoặc CLINIC_ADMIN được hoàn thành lịch hẹn.',
      ],
    ])(
      'returns 403 to the customer who booked it, in %s',
      async (language, message) => {
        const response = await complete(CONFIRMED_ID, {
          sub: CUSTOMER_ID,
          role: RoleEnum.CUSTOMER,
          language,
        }).expect(403);

        expect(response.body).toMatchObject({ statusCode: 403, message });
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expectUnchanged(CONFIRMED_ID, AppointmentStatusEnum.CONFIRMED);
      },
    );

    it.each([
      ['en', 'The appointment ID is invalid.'],
      ['vi', 'ID lịch hẹn không hợp lệ.'],
    ])('returns 400 for an invalid uuid in %s', async (language, message) => {
      const response = await complete('not-a-uuid', { language }).expect(400);
      expect(response.body.message).toBe(message);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('returns 401 without a token in %s', async (language, message) => {
      const response = await request(app.getHttpServer())
        .post(`/api/appointments/${CONFIRMED_ID}/complete`)
        .set('Accept-Language', language)
        .expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message });
      expectUnchanged(CONFIRMED_ID, AppointmentStatusEnum.CONFIRMED);
    });
  });

  describe('applyAppointmentScope', () => {
    it('matches nothing for a viewer with no appointment role', () => {
      const qb = createQueryBuilder('appointment');
      applyAppointmentScope(qb as never, { sub: CUSTOMER_ID, roles: [] });
      expect(listConditions).toEqual(['1 = 0']);
    });

    it('matches nothing for a customer token without a subject', () => {
      const qb = createQueryBuilder('appointment');
      applyAppointmentScope(qb as never, {
        sub: '',
        roles: [RoleEnum.CUSTOMER],
      });
      expect(listConditions).toEqual(['1 = 0']);
    });
  });
});
