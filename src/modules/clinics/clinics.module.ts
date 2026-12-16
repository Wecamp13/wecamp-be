import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { ClinicsAuthReader } from './clinics-auth.reader.js';
import { ClinicsController } from './clinics.controller.js';
import { ClinicsService } from './clinics.service.js';
import { ClinicEntity } from './entities/clinic.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([ClinicEntity]), AuthModule],
  controllers: [ClinicsController],
  providers: [ClinicsService, ClinicsAuthReader],
})
export class ClinicsModule {}
