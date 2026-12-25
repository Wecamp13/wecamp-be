import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import RoleSeeder from './role.seeder.js';
import UserSeeder from './user.seeder.js';
import PetSeeder from './pet.seed.js';
import ClinicSeeder from './clinic.seed.js';
import AppointmentSeeder from './appointment.seed.js';
import MedicalRecordSeeder from './medical-record.seed.js';
import PrescriptionSeeder from './prescription.seed.js';
import ClinicServiceSeeder from './clinic-service.seed.js';
import VaccinationSeeder from './vaccination.seed.js';
import NotificationSeeder from './notification.seed.js';

export default class MainSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    console.log('[Seeder] Starting database seeding...');

    await new RoleSeeder().run(dataSource);
    await new UserSeeder().run(dataSource);
    await new PetSeeder().run(dataSource);
    await new ClinicSeeder().run(dataSource);
    await new ClinicServiceSeeder().run(dataSource);
    await new AppointmentSeeder().run(dataSource);
    await new MedicalRecordSeeder().run(dataSource);
    await new PrescriptionSeeder().run(dataSource);
    await new VaccinationSeeder().run(dataSource);
    await new NotificationSeeder().run(dataSource);

    console.log('[Seeder] Database seeding completed');
  }
}
