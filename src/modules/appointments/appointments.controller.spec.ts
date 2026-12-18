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
import { QueryFailedError } from 'typeorm';
import type { EntityTarget, FindOneOptions } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { todayInAppTimezone } from '../../common/utils/date.util.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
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
  let histories: Record<string, unknown>[];
  // Lets a test make both concurrent requests pass the duplicate pre-check.
  let skipDuplicatePrecheck: boolean;
  const afterCommit = vi.fn();

  const isActiveDuplicate = (row: Omit<StoredAppointment, 'id'>) =>
    stored.some(
      (a) =>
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
        if (target === AppointmentEntity) {
          if (skipDuplicatePrecheck) return Promise.resolve(false);
          return Promise.resolve(
            isActiveDuplicate(w as Omit<StoredAppointment, 'id'>),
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
        throw new Error('unexpected findOne');
      },
    ),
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

  // Like a real transaction: rows it wrote are removed again if it throws.
  const transaction = vi.fn(async (work: (m: unknown) => Promise<unknown>) => {
    const written: object[] = [];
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
      throw error;
    }
  });

  const findOneOrFail = vi.fn(({ where }: { where: { id: string } }) => {
    const row = stored.find((a) => a.id === where.id)!;
    const clinic = clinics.find((c) => c.id === row.clinic_id)!;
    const service = services.find((s) => s.id === row.clinic_service_id);
    return Promise.resolve({
      ...row,
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      cancellation_reason: null,
      created_at: new Date('2026-12-18T08:00:00.000Z'),
      updated_at: new Date('2026-12-18T08:00:00.000Z'),
      pet: { id: row.pet_id, name: 'Milo', species: 'Dog' },
      clinic: { id: clinic.id, name: clinic.name },
      clinic_service: service ? { id: service.id, name: service.name } : null,
      requester: { id: row.requested_by, full_name: 'Alice' },
      reviewer: null,
    });
  });

  let app: INestApplication<App>;

  const tokenFor = (sub: string, role = RoleEnum.CUSTOMER) =>
    jwt.sign({ sub, roles: [role], jti: `test-${sub}` });

  const today = todayInAppTimezone();
  const tomorrow = todayInAppTimezone(new Date(Date.now() + DAY_MS));
  const yesterday = todayInAppTimezone(new Date(Date.now() - DAY_MS));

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
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(AppointmentEntity),
          useValue: { manager: { transaction }, findOneOrFail },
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
      {
        id: 'b1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
        owner_user_id: OTHER_CUSTOMER_ID,
      },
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
});
