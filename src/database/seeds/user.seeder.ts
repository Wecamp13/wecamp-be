import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import {
  ensureUsersHaveRoles,
  isDemoEnabled,
  demoPassword,
  upsertUser,
  userAvatarUrl,
  optionalAvatarUrl,
  randomPersonName,
  createRng,
  randomInt,
} from './_seed-helpers.js';

export const PRIMARY_ACCOUNTS = [
  {
    envEmail: 'SEED_ADMIN_EMAIL',
    envPassword: 'SEED_ADMIN_PASSWORD',
    fullName: 'System Administrator',
    phone: '0900000001',
    role: RoleEnum.ADMIN,
    gender: 'Male' as const,
  },
  {
    envEmail: 'SEED_PARTNER_EMAIL',
    envPassword: 'SEED_PARTNER_PASSWORD',
    fullName: 'Clinic Administrator',
    phone: '0900000002',
    role: RoleEnum.CLINIC_ADMIN,
    gender: 'Female' as const,
  },
  {
    envEmail: 'SEED_CUSTOMER_EMAIL',
    envPassword: 'SEED_CUSTOMER_PASSWORD',
    fullName: 'Demo Customer',
    phone: '0900000003',
    role: RoleEnum.CUSTOMER,
    gender: 'Male' as const,
  },
] as const;

export const BULK_CLINIC_ADMIN_COUNT = 14;
export const BULK_CUSTOMER_COUNT = 24;

export default class UserSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const roles = await ensureUsersHaveRoles(dataSource);

    for (const account of PRIMARY_ACCOUNTS) {
      const email = process.env[account.envEmail];
      const password = process.env[account.envPassword];
      if (!email || !password) {
        throw new Error(
          `${account.envEmail} and ${account.envPassword} must be defined`,
        );
      }
      await upsertUser(dataSource, roles, {
        email,
        password,
        fullName: account.fullName,
        phone: account.phone,
        role: account.role,
        avatarUrl: null,
      });
    }

    if (!isDemoEnabled()) {
      console.log('[Seeder] Demo data disabled: only primary accounts ensured');
      return;
    }

    // 2. bulk shared password
    const demoPass = demoPassword();
    const rng = createRng('bulk-users');
    const portraitCounters = { Male: 3, Female: 2 };

    for (let i = 1; i <= BULK_CLINIC_ADMIN_COUNT; i++) {
      const name = randomPersonName(rng);
      const email = `clinic-admin-${String(i).padStart(2, '0')}@petcare.demo`;
      const portraitIndex = portraitCounters[name.gender]++;
      await upsertUser(dataSource, roles, {
        email,
        password: demoPass,
        fullName: name.fullName,
        phone: `09${randomInt(10, 99, rng)}${randomInt(100000, 999999, rng)}`,
        role: RoleEnum.CLINIC_ADMIN,
        avatarUrl: optionalAvatarUrl(
          userAvatarUrl(email, name.gender, portraitIndex),
          email,
          75,
        ),
      });
    }

    for (let i = 1; i <= BULK_CUSTOMER_COUNT; i++) {
      const name = randomPersonName(rng);
      const email = `customer-${String(i).padStart(2, '0')}@petcare.demo`;
      const portraitIndex = portraitCounters[name.gender]++;
      await upsertUser(dataSource, roles, {
        email,
        password: demoPass,
        fullName: name.fullName,
        phone: `09${randomInt(10, 99, rng)}${randomInt(100000, 999999, rng)}`,
        role: RoleEnum.CUSTOMER,
        avatarUrl: optionalAvatarUrl(
          userAvatarUrl(email, name.gender, portraitIndex),
          email,
          75,
        ),
      });
    }

    console.log(
      `[Seeder] Users seeded: primary accounts plus ${BULK_CLINIC_ADMIN_COUNT} clinic admins and ${BULK_CUSTOMER_COUNT} customers`,
    );
  }
}
