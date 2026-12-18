import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { AppointmentTransitionService } from './appointment-transition.service.js';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AppointmentEntity,
      AppointmentStatusHistoryEntity,
      ClinicServiceEntity,
    ]),
  ],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, AppointmentTransitionService],
  exports: [AppointmentTransitionService],
})
export class AppointmentsModule {}
