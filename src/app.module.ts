import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
export const { ObserveModule, ObserveInstrument } = createObserveModule();
import {
  I18nModule,
  I18nJsonLoader,
  AcceptLanguageResolver,
} from 'nestjs-i18n';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { UsersModule } from './modules/users/users.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { RedisModule } from './modules/redis/redis.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { ProfileModule } from './modules/profile/profile.module.js';
import { PetsModule } from './modules/pets/pets.module.js';
import { ClinicsModule } from './modules/clinics/clinics.module.js';
import { AppointmentsModule } from './modules/appointments/appointments.module.js';
import { MedicalRecordsModule } from './modules/medical-records/medical-records.module.js';
import { VaccinationsModule } from './modules/vaccinations/vaccinations.module.js';
import { ClinicServicesModule } from './modules/clinic-services/clinic-services.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PrescriptionsModule } from './modules/prescriptions/prescriptions.module.js';
import { DiagnosesModule } from './modules/diagnoses/diagnoses.module.js';
import { ChatbotModule } from './modules/chatbot/chatbot.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    // ObserveModule.forRoot({
    //   appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
    //   appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
    //   serviceId: 'booking-hotel',
    // }),
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      useFactory: (configService: ConfigService) => {
        const timezone = configService.getOrThrow<string>('TZ');
        process.env.TZ = timezone;

        return {
          type: 'postgres',
          host: configService.getOrThrow<string>('DB_HOST'),
          port: configService.getOrThrow<number>('DB_PORT'),
          username: configService.getOrThrow<string>('DB_USERNAME'),
          password: configService.getOrThrow<string>('DB_PASSWORD'),
          database: configService.getOrThrow<string>(`DB_DATABASE`),
          // entities: [join(__dirname, '**', '*.entity{.ts,.js}')],
          autoLoadEntities: true,
          synchronize:
            configService.getOrThrow<string>('NODE_ENV') === 'development',
          extra: {
            options: `-c timezone=${timezone}`,
          },
        };
      },
      inject: [ConfigService],
    }),
    I18nModule.forRoot({
      fallbackLanguage: 'en',
      loader: I18nJsonLoader,
      loaderOptions: {
        // path: join(import.meta.dirname, 'i18n'),
        path: join(process.cwd(), 'i18n'),
        watch: true,
      },
      resolvers: [AcceptLanguageResolver],
    }),
    UsersModule,
    RolesModule,
    AuthModule,
    RedisModule,
    MediaModule,
    ProfileModule,
    PetsModule,
    ClinicsModule,
    AppointmentsModule,
    VaccinationsModule,
    MedicalRecordsModule,
    ClinicServicesModule,
    NotificationsModule,
    PrescriptionsModule,
    DiagnosesModule,
    ChatbotModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
