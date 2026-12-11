import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';

export default class RoleSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const repository = dataSource.getRepository(RoleEntity);

    const roles = [
      {
        name: RoleEnum.ADMIN,
        description: 'Administrator with full system access',
      },
      {
        name: RoleEnum.CUSTOMER,
        description: 'Customer who can search and book appointments',
      },
      {
        name: RoleEnum.CLINIC_ADMIN,
        description:
          'Clinic admin who manages appointments and medical_records',
      },
    ];

    for (const roleData of roles) {
      const existingRole = await repository.findOne({
        where: { name: roleData.name },
      });

      if (existingRole) {
        // Update description if it has changed.
        existingRole.description = roleData.description;
        await repository.save(existingRole);
        continue;
      }

      const role = repository.create(roleData);
      await repository.save(role);
    }

    console.log('[Seeder] Roles seeded successfully');
  }
}
