import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { hashPassword } from '../../common/utils/password.util.js';

export default class UserSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const userRepo = dataSource.getRepository(UserEntity);
    const roleRepo = dataSource.getRepository(RoleEntity);

    const accounts = [
      {
        email: process.env.SEED_ADMIN_EMAIL,
        password: process.env.SEED_ADMIN_PASSWORD,
        full_name: 'System Administrator',
        phone: '0900000001',
        role: RoleEnum.ADMIN,
      },
      {
        email: process.env.SEED_PARTNER_EMAIL,
        password: process.env.SEED_PARTNER_PASSWORD,
        full_name: 'Hotel Partner',
        phone: '0900000002',
        role: RoleEnum.PARTNER,
      },
      {
        email: process.env.SEED_CUSTOMER_EMAIL,
        password: process.env.SEED_CUSTOMER_PASSWORD,
        full_name: 'Demo Customer',
        phone: '0900000003',
        role: RoleEnum.CUSTOMER,
      },
    ];

    for (const account of accounts) {
      const { email, password, full_name, phone, role } = account;

      if (!email || !password) {
        throw new Error(
          `SEED_${role}_EMAIL and SEED_${role}_PASSWORD must be defined`,
        );
      }

      // Check existing account
      const existingUser = await userRepo.findOne({
        where: { email },
      });

      if (existingUser) {
        console.log(`[Seeder] ${role} account already exists, skipping`);
        continue;
      }

      // Find role
      const roleEntity = await roleRepo.findOne({
        where: { name: role },
      });

      if (!roleEntity) {
        throw new Error(`${role} role not found. Please run RoleSeeder first.`);
      }

      // Hash password
      const passwordHash = await hashPassword(password);

      // Create account
      const user = userRepo.create({
        email,
        password_hash: passwordHash,
        full_name,
        phone,
        is_email_verified: true,
        is_active: true,
        roles: [roleEntity],
      });

      await userRepo.save(user);

      console.log(`[Seeder] ${role} account created successfully`);
    }
  }
}
