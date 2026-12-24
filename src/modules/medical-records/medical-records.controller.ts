import {
  Controller,
  Req,
  Get,
  Query,
  Post,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  Body,
  HttpCode,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { MedicalRecordsService } from './medical-records.service.js';
import {
  RecordQueryDto,
  CreateRecordDto,
  EditRecordDto,
  CreateDiagnosisDto,
  EditDiagnosisDto,
} from './medical-records.dto.js';

@ApiBearerAuth()
@ApiTags('Medical records')
@Controller()
export class MedicalRecordsController {
  constructor(private readonly service: MedicalRecordsService) {}
  // SCRUM-248: List accessible visits, optionally filtered by pet or clinic.
  @Get('medical-records')
  @Roles(RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN)
  list(@Req() req: RequestWithUser, @Query() query: RecordQueryDto) {
    return this.service.list(req.user, query);
  }
  // SCRUM-237: Open a record using its own ID.
  @Get('medical-records/:id')
  @Roles(RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN)
  detail(@Req() req: RequestWithUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(req.user, id);
  }
  // SCRUM-238: Open the same record from the appointment page using the visit ID.
  @Get('appointments/:appointmentId/medical-record')
  @Roles(RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN)
  byAppointment(
    @Req() req: RequestWithUser,
    @Param('appointmentId', ParseUUIDPipe) id: string,
  ) {
    return this.service.byAppointment(req.user, id);
  }
  // SCRUM-249: Create the visit's medical record after checking clinic access.
  @Post('appointments/:appointmentId/medical-record')
  @Roles(RoleEnum.CLINIC_ADMIN)
  create(
    @Req() req: RequestWithUser,
    @Param('appointmentId', ParseUUIDPipe) id: string,
    @Body() body: CreateRecordDto,
  ) {
    return this.service.create(req.user, id, body);
  }
  // SCRUM-250: Correct findings or treatment while keeping the original appointment.
  @Patch('medical-records/:id')
  @Roles(RoleEnum.CLINIC_ADMIN)
  update(
    @Req() req: RequestWithUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditRecordDto,
  ) {
    return this.service.update(req.user, id, body);
  }
  // SCRUM-251: Show the record's diagnoses in creation order.
  @Get('medical-records/:medicalRecordId/diagnoses')
  @Roles(RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN)
  diagnoses(
    @Req() req: RequestWithUser,
    @Param('medicalRecordId', ParseUUIDPipe) id: string,
  ) {
    return this.service.diagnoses(req.user, id);
  }
  // SCRUM-252: Attach a new diagnosis to the record in the URL.
  @Post('medical-records/:medicalRecordId/diagnoses')
  @Roles(RoleEnum.CLINIC_ADMIN)
  addDiagnosis(
    @Req() req: RequestWithUser,
    @Param('medicalRecordId', ParseUUIDPipe) id: string,
    @Body() body: CreateDiagnosisDto,
  ) {
    return this.service.addDiagnosis(req.user, id, body);
  }
  // SCRUM-253: Edit the diagnosis name or notes.
  @Patch('diagnoses/:id')
  @Roles(RoleEnum.CLINIC_ADMIN)
  updateDiagnosis(
    @Req() req: RequestWithUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditDiagnosisDto,
  ) {
    return this.service.updateDiagnosis(req.user, id, body);
  }
  // SCRUM-254: Permanently remove one diagnosis and return an empty 204 response.
  @Delete('diagnoses/:id')
  @Roles(RoleEnum.CLINIC_ADMIN)
  @HttpCode(204)
  deleteDiagnosis(
    @Req() req: RequestWithUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.deleteDiagnosis(req.user, id);
  }
}
