import { DataSource, SelectQueryBuilder } from 'typeorm';
import type { ObjectLiteral } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { UserTokenEntity } from '../auth/entities/auth.entity.js';
import { OAuthAccountEntity } from '../auth/entities/oauth-account.entity.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import type { AppointmentViewer } from './appointment-scope.js';
import { AppointmentsService } from './appointments.service.js';
import type { QueryAppointmentDto } from './dto/query-appointment.dto.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';

const USER_ID = '0c442ae0-e111-44aa-baa2-428aeb77409a';
const CLINIC_ID = 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10';
const APPOINTMENT_ID = '6f1c2d3e-4b5a-4c69-8d7e-9f0a1b2c3d4e';

// The real SQL TypeORM builds for the list and the details, from entity metadata alone: no
// database connection. The endpoint tests run against an in-memory fake that
// cannot see the clinic_admins subquery, the joins or the paging, so this file
// pins those parts of the query.
describe('Appointment list and details SQL', () => {
  let service: AppointmentsService;
  let captured: {
    kind: 'page' | 'count' | 'one';
    sql: string;
    params: unknown[];
  }[];

  beforeAll(async () => {
    const dataSource = new DataSource({
      type: 'postgres',
      entities: [
        AppointmentEntity,
        AppointmentStatusHistoryEntity,
        ClinicAdminEntity,
        ClinicEntity,
        ClinicServiceEntity,
        OAuthAccountEntity,
        PetEntity,
        RoleEntity,
        UserEntity,
        UserTokenEntity,
      ],
    });
    // Builds the entity metadata that initialize() would, without connecting.
    await (
      dataSource as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    service = new AppointmentsService(
      dataSource.getRepository(AppointmentEntity),
      dataSource.getRepository(AppointmentStatusHistoryEntity),
      {} as never,
      {} as never,
    );
  });

  beforeEach(() => {
    captured = [];
    // getQueryAndParameters() gives the builder's SELECT; for the count query
    // TypeORM swaps the select list for COUNT(DISTINCT id) only when it runs.
    const capture = (
      kind: 'page' | 'count' | 'one',
      qb: SelectQueryBuilder<ObjectLiteral>,
    ) => {
      const [sql, params] = qb.getQueryAndParameters();
      captured.push({ kind, sql, params });
    };
    vi.spyOn(SelectQueryBuilder.prototype, 'getMany').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        capture('page', this);
        return Promise.resolve([]);
      },
    );
    vi.spyOn(SelectQueryBuilder.prototype, 'getCount').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        capture('count', this);
        return Promise.resolve(0);
      },
    );
    vi.spyOn(SelectQueryBuilder.prototype, 'getOne').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        capture('one', this);
        return Promise.resolve(new AppointmentEntity());
      },
    );
  });

  afterEach(() => vi.restoreAllMocks());

  // A plain object type: the DTO class itself must not be spread.
  type ListQuery = Omit<QueryAppointmentDto, never>;
  const baseQuery: ListQuery = {
    page: 1,
    limit: 10,
    sort_by: 'created_at',
    sort_order: 'DESC',
  };

  const run = async (
    viewer: AppointmentViewer,
    query: Partial<ListQuery> = {},
  ) => {
    await service.findAll(viewer, { ...baseQuery, ...query });
    const page = captured.find(({ kind }) => kind === 'page')!;
    const count = captured.find(({ kind }) => kind === 'count')!;
    return { page, count };
  };

  const whereOf = (sql: string) => {
    const start = sql.indexOf(' WHERE ');
    if (start === -1) return '';
    const end = sql.indexOf(' ORDER BY ', start);
    return sql.slice(start + ' WHERE '.length, end === -1 ? undefined : end);
  };

  const ASSIGNED_CLINICS =
    '"appointment"."clinic_id" IN (SELECT "scope_clinic_admin"."clinic_id" AS "scope_clinic_admin_clinic_id" FROM "clinic_admins" "scope_clinic_admin" WHERE "scope_clinic_admin"."user_id" = $1)';

  it.each([
    ['CUSTOMER', [RoleEnum.CUSTOMER], '("appointment"."requested_by" = $1)'],
    ['CLINIC_ADMIN', [RoleEnum.CLINIC_ADMIN], `(${ASSIGNED_CLINICS})`],
    [
      'CUSTOMER and CLINIC_ADMIN',
      [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
      `("appointment"."requested_by" = $1 OR ${ASSIGNED_CLINICS})`,
    ],
    ['no appointment role', ['GUEST'], '1 = 0'],
    ['ADMIN', [RoleEnum.ADMIN], ''],
  ])(
    'scopes a %s viewer by the user id from the token',
    async (_case, roles, where) => {
      const { page, count } = await run({ sub: USER_ID, roles });
      expect(whereOf(page.sql)).toBe(where);
      expect(whereOf(count.sql)).toBe(where);
      const expectedParams = where.includes('$1') ? [USER_ID] : [];
      expect(page.params).toEqual(expectedParams);
      expect(count.params).toEqual(expectedParams);
    },
  );

  it('keeps the scope grouped ahead of every filter', async () => {
    const { page, count } = await run(
      { sub: USER_ID, roles: [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN] },
      {
        status: 'PENDING' as QueryAppointmentDto['status'],
        clinic_id: CLINIC_ID,
        from_date: '2026-12-01',
        to_date: '2026-12-31',
      },
    );
    const where =
      `("appointment"."requested_by" = $1 OR ${ASSIGNED_CLINICS})` +
      ' AND "appointment"."status" = $2' +
      ' AND "appointment"."clinic_id" = $3' +
      ' AND "appointment"."appointment_date" >= $4' +
      ' AND "appointment"."appointment_date" <= $5';
    expect(whereOf(page.sql)).toBe(where);
    expect(whereOf(count.sql)).toBe(where);
    expect(page.params).toEqual([
      USER_ID,
      'PENDING',
      CLINIC_ID,
      '2026-12-01',
      '2026-12-31',
    ]);
  });

  it('joins related rows even when they are soft-deleted, selecting only shown columns', async () => {
    const { page } = await run({ sub: USER_ID, roles: [RoleEnum.ADMIN] });
    for (const join of [
      'LEFT JOIN "pets" "pet" ON "pet"."id"="appointment"."pet_id"',
      'LEFT JOIN "clinics" "clinic" ON "clinic"."id"="appointment"."clinic_id"',
      'LEFT JOIN "clinic_services" "clinic_service" ON "clinic_service"."id"="appointment"."clinic_service_id"',
      'LEFT JOIN "users" "requester" ON "requester"."id"="appointment"."requested_by"',
      'LEFT JOIN "users" "reviewer" ON "reviewer"."id"="appointment"."reviewed_by"',
    ]) {
      expect(page.sql).toContain(join);
    }
    expect(page.sql).not.toContain('deleted_at" IS NULL');

    // Exactly the columns the response shows, so no email, phone or owner leaks.
    const selectList = page.sql.slice(0, page.sql.indexOf(' FROM '));
    const columnsOf = (alias: string) =>
      [...selectList.matchAll(new RegExp(`"${alias}"\\."(\\w+)"`, 'g'))]
        .map((match) => match[1])
        .sort();
    expect(columnsOf('pet')).toEqual(['id', 'name', 'species']);
    expect(columnsOf('clinic')).toEqual(['id', 'name']);
    expect(columnsOf('clinic_service')).toEqual(['id', 'name']);
    expect(columnsOf('requester')).toEqual(['full_name', 'id']);
    expect(columnsOf('reviewer')).toEqual(['full_name', 'id']);
  });

  it('counts on the appointments table alone', async () => {
    const { count } = await run({ sub: USER_ID, roles: [RoleEnum.CUSTOMER] });
    expect(count.sql).toMatch(
      / FROM "appointments" "appointment" WHERE \("appointment"\."requested_by" = \$1\)$/,
    );
    expect(count.sql).not.toContain('JOIN');
    expect(count.sql).not.toContain('LIMIT');
    expect(count.params).toEqual([USER_ID]);
  });

  it.each([
    ['created_at', 'DESC', '"appointment"."created_at" DESC'],
    ['appointment_date', 'ASC', '"appointment"."appointment_date" ASC'],
    ['status', 'ASC', '"appointment"."status" ASC'],
  ])(
    'sorts by %s %s with id as the tie-breaker and pages with LIMIT/OFFSET',
    async (sort_by, sort_order, orderBy) => {
      const { page } = await run(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        {
          sort_by: sort_by as QueryAppointmentDto['sort_by'],
          sort_order: sort_order as QueryAppointmentDto['sort_order'],
          page: 3,
          limit: 20,
        },
      );
      expect(page.sql).toMatch(
        new RegExp(
          ` ORDER BY ${orderBy.replace(/"/g, '"?')}, "?appointment"?\\."?id"? DESC LIMIT 20 OFFSET 40$`,
        ),
      );
    },
  );

  it('refuses a sort field outside the fixed list before querying', async () => {
    await expect(
      service.findAll(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        {
          ...baseQuery,
          sort_by: 'id; DROP TABLE appointments' as never,
        },
      ),
    ).rejects.toThrow('Unsupported sort field');
    expect(captured).toEqual([]);
  });

  it.each([
    [
      'CUSTOMER',
      [RoleEnum.CUSTOMER],
      '("appointment"."requested_by" = $1) AND "appointment"."id" = $2',
    ],
    [
      'CLINIC_ADMIN',
      [RoleEnum.CLINIC_ADMIN],
      `(${ASSIGNED_CLINICS}) AND "appointment"."id" = $2`,
    ],
    [
      'CUSTOMER and CLINIC_ADMIN',
      [RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN],
      `("appointment"."requested_by" = $1 OR ${ASSIGNED_CLINICS}) AND "appointment"."id" = $2`,
    ],
    ['no appointment role', ['GUEST'], '1 = 0 AND "appointment"."id" = $1'],
    ['ADMIN', [RoleEnum.ADMIN], '"appointment"."id" = $1'],
  ])(
    'looks one appointment up inside the scope of a %s actor',
    async (_case, roles, where) => {
      await service.findOneInScope(APPOINTMENT_ID, { sub: USER_ID, roles });
      const [one] = captured;
      expect(whereOf(one.sql)).toBe(where);
      expect(one.params).toEqual(
        where.includes('$2') ? [USER_ID, APPOINTMENT_ID] : [APPOINTMENT_ID],
      );
    },
  );

  it('loads the same columns and joins for the details as for a list item', async () => {
    const admin = { sub: USER_ID, roles: [RoleEnum.ADMIN] };
    const { page } = await run(admin);
    await service.findOneInScope(APPOINTMENT_ID, admin);
    const one = captured.find(({ kind }) => kind === 'one')!;
    expect(one.sql.slice(0, one.sql.indexOf(' WHERE '))).toBe(
      page.sql.slice(0, page.sql.indexOf(' ORDER BY ')),
    );
  });

  it('reads the status history of one appointment oldest first, with the user who made each change', async () => {
    await service.findStatusHistory(APPOINTMENT_ID, {
      sub: USER_ID,
      roles: [RoleEnum.ADMIN],
    });
    const history = captured.find(({ kind }) => kind === 'page')!;
    const [, orderBy] = history.sql.split(' ORDER BY ');

    expect(history.sql).toMatch(
      /^SELECT .* FROM "appointment_status_histories" /,
    );
    expect(history.sql).toMatch(
      /INNER JOIN "users" "(\w+)" ON "\1"\."id"="AppointmentStatusHistoryEntity"\."changed_by"/,
    );
    expect(whereOf(history.sql)).toBe(
      '(("AppointmentStatusHistoryEntity"."appointment_id" = $1))',
    );
    expect(history.params).toEqual([APPOINTMENT_ID]);
    expect(orderBy).toBe(
      '"AppointmentStatusHistoryEntity_created_at" ASC, "AppointmentStatusHistoryEntity_id" ASC',
    );
    // A soft-deleted user still shows as the author of their changes.
    expect(history.sql).not.toContain('deleted_at');
    // Only the columns the response shows, not the user's email or password.
    expect(history.sql).not.toMatch(/"(email|password)"/);
  });
});
