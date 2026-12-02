import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import RoleSeeder from './role.seeder.js';
import UserSeeder from './user.seeder.js';

export default class MainSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    console.log('[Seeder] Starting database seeding...');

    await new RoleSeeder().run(dataSource);
    await new UserSeeder().run(dataSource);

    console.log('[Seeder] Database seeding completed');
  }
}
