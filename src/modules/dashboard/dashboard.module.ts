import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([AppointmentEntity])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
