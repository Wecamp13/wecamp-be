import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { PetEntity } from '../../modules/pets/entities/pet.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';

import {
  PET_SEED_IDS,
  findCustomerUsers,
  findPetsByOwner,
  isDemoEnabled,
  deterministicUuid,
  createRng,
  randomInt,
  buildPetDefinitions,
  petAvatarUrl,
  optionalAvatarUrl,
} from './_seed-helpers.js';

export { PET_SEED_IDS };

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

    // 1. Core demo pets (always seeded).
    const corePets = [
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
        notes: 'Milo is an energetic and affectionate Beagle who loves long outdoor walks and playing fetch in the park. He is friendly with children and other dogs, enjoys meeting new people, and is always motivated by treats. His owner brings him in regularly for wellness examinations and preventive care.',
        avatar_url: petAvatarUrl('Dog', 1),
      },
      {
        id: PET_SEED_IDS.LUNA,
        owner_user_id: owner.id,
        name: 'Luna',
        species: 'Cat',
        breed: 'British Shorthair',
        gender: 'Female',
        date_of_birth: '2021-03-20',
        weight: '4.2',
        color: 'Grey',
        notes: 'Luna is a calm and independent British Shorthair who enjoys quiet naps in sunny spots and watching birds from the window. She is gentle with visitors, prefers a slow approach at the clinic, and relaxes quickly with soft brushing. Her owner keeps her vaccinations and dental checks up to date.',
        avatar_url: petAvatarUrl('Cat', 1),
      },
    ];
    for (const pet of corePets) {
      await dataSource
        .getRepository(PetEntity)
        .createQueryBuilder()
        .insert()
        .values(pet)
        .orIgnore()
        .execute();
      // Refresh the seeded profile if the row already existed (for example a
      // legacy row with only a name/species or an older description).
      await dataSource.getRepository(PetEntity).update(
        { id: pet.id },
        {
          breed: pet.breed,
          gender: pet.gender,
          date_of_birth: pet.date_of_birth,
          weight: pet.weight,
          color: pet.color,
          notes: pet.notes,
          avatar_url: pet.avatar_url,
        },
      );
    }

    if (!isDemoEnabled()) {
      console.log('[Seeder] Demo data disabled: only core pets ensured');
      return;
    }

    // 2. Bulk demo pets: 0 to 5 per bulk customer, naturally distributed. The
    //    primary customer keeps only the two core pets so every customer stays
    //    within the 0-5 range.
    const customers = await findCustomerUsers(dataSource);
    customers.sort((a, b) => a.email.localeCompare(b.email));
    const avatarCounters = { Dog: 2, Cat: 2 };
    let totalPets = 0;

    for (const customer of customers) {
      if (customer.email === email) {
        continue;
      }
      const existing = await findPetsByOwner(dataSource, customer.id);
      const existingByName = new Map(
        existing.map((p) => [p.name.toLowerCase(), p]),
      );

      const customerRng = createRng(`pets-${customer.id}`);
      const petCount = randomInt(0, 5, customerRng);
      const definitions = buildPetDefinitions(customerRng, petCount);
      const repo = dataSource.getRepository(PetEntity);

      for (const [index, def] of definitions.entries()) {
        // Avatar index advances for every planned pet so reruns map the same
        // image to the same pet.
        const avatarIndex = avatarCounters[def.species]++;
        const id = deterministicUuid(`pet-${customer.id}-${index}-${def.name}`);
        const avatarUrl = optionalAvatarUrl(
          petAvatarUrl(def.species, avatarIndex),
          id,
          70,
        );
        const existingPet = existingByName.get(def.name.toLowerCase());
        if (existingPet) {
          // Only refresh a row that this seeder owns (deterministic id). A
          // manually created pet with the same name is left untouched.
          if (existingPet.id === id) {
            await repo.update(
              { id },
              {
                breed: def.breed,
                gender: def.gender,
                date_of_birth: def.dateOfBirth,
                weight: def.weight,
                color: def.color,
                notes: def.notes,
                avatar_url: avatarUrl,
              },
            );
          }
          continue;
        }

        await repo
          .createQueryBuilder()
          .insert()
          .values({
            id,
            owner_user_id: customer.id,
            name: def.name,
            species: def.species,
            breed: def.breed,
            gender: def.gender,
            date_of_birth: def.dateOfBirth,
            weight: def.weight,
            color: def.color,
            notes: def.notes,
            avatar_url: avatarUrl,
          })
          .orIgnore()
          .execute();
        existingByName.set(def.name.toLowerCase(), { id } as PetEntity);
        totalPets++;
      }
    }

    console.log(
      `[Seeder] Pets seeded: 2 core pets plus ${totalPets} demo pets (0-5 per customer)`,
    );
  }
}
