import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { PetEntity } from '../../modules/pets/entities/pet.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';

export const PET_SEED_IDS = {
  MILO: 'ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf',
  LUNA: '88de8ff0-7bee-4e0c-a38d-534a163ea652',
} as const;

export default class PetSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const email = process.env.SEED_CUSTOMER_EMAIL;
    if (!email) {
      throw new Error('SEED_CUSTOMER_EMAIL must be defined');
    }

    const owner = await dataSource.getRepository(UserEntity).findOne({
      select: { id: true },
      where: { email, roles: { name: RoleEnum.CUSTOMER } },
    });

    if (!owner) {
      throw new Error(
        'Run UserSeeder with a CUSTOMER account before PetSeeder',
      );
    }

    await dataSource
      .getRepository(PetEntity)
      .createQueryBuilder()
      .insert()
      .values([
        {
          id: PET_SEED_IDS.MILO,
          owner_user_id: owner.id,
          name: 'Milo',
          species: 'Dog',
          breed: 'Beagle',
          gender: 'Male',
          date_of_birth: '2022-06-15',
          weight: '12.4',
          color: 'Tri-color',
          notes: 'Demo pet with a complete profile.',
          avatar_url: 'https://placehold.co/256x256/png?text=Milo',
        },
        {
          id: PET_SEED_IDS.LUNA,
          owner_user_id: owner.id,
          name: 'Luna',
          species: 'Cat',
        },
      ])
      .orIgnore()
      .execute();
  }
}
