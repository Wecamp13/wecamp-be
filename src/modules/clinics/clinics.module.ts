import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClinicEntity } from './entities/clinic.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([ClinicEntity])],
})
export class ClinicsModule {}
