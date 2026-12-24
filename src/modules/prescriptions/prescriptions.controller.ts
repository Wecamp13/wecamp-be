import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseFilters,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  I18nValidationExceptionFilter,
  i18nValidationErrorFactory,
} from 'nestjs-i18n';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { CreatePrescriptionDto } from './dto/create-prescription.dto.js';
import {
  CreatedPrescriptionResponseDto,
  DeletedPrescriptionResponseDto,
  PrescriptionResponseDto,
  UpdatedPrescriptionResponseDto,
  type PrescriptionDto,
} from './dto/prescription-response.dto.js';
import { UpdatePrescriptionDto } from './dto/update-prescription.dto.js';
import { PatchPrescriptionBodyGuard } from './guards/patch-prescription-body.guard.js';
import { ParseMedicalRecordIdPipe } from './parse-medical-record-id.pipe.js';
import { ParsePrescriptionIdPipe } from './parse-prescription-id.pipe.js';
import { PrescriptionsService } from './prescriptions.service.js';

function localizedPipe(expectedType: new () => object, unexpectedKey: string) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors) => {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation) {
          error.constraints.whitelistValidation = unexpectedKey;
        }
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}

const createBodyPipe = localizedPipe(
  CreatePrescriptionDto,
  'validation.prescriptions.unexpected_field',
);

const updateBodyPipe = localizedPipe(
  UpdatePrescriptionDto,
  'validation.prescriptions.unexpected_field',
);

const viewRoles = [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER];
const writeRoles = [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN];

@ApiTags('Prescriptions')
@ApiBearerAuth()
@Controller()
export class PrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get('medical-records/:medicalRecordId/prescription')
  @Roles(...viewRoles)
  @ApiOperation({
    summary: 'Get the prescription of a medical record',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501. medical_record_id comes from the path.',
  })
  @ApiParam({
    name: 'medicalRecordId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ type: PrescriptionResponseDto })
  @ApiBadRequestResponse({ description: 'The medical record ID is invalid.' })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Your account cannot view this prescription.',
  })
  @ApiNotFoundResponse({
    description: 'The medical record or its prescription was not found.',
  })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  findByMedicalRecordId(
    @Param('medicalRecordId', ParseMedicalRecordIdPipe) medicalRecordId: string,
    @Req() request: RequestWithUser,
  ): Promise<PrescriptionDto> {
    return this.prescriptions.findByMedicalRecordId(
      medicalRecordId,
      request.user,
    );
  }

  @Post('medical-records/:medicalRecordId/prescription')
  @Roles(...writeRoles)
  @ApiOperation({
    summary: 'Create a prescription for a medical record',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501. Each medical record can have at most one prescription. medical_record_id comes from the path.',
  })
  @ApiParam({
    name: 'medicalRecordId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiBody({ type: CreatePrescriptionDto })
  @ApiCreatedResponse({ type: CreatedPrescriptionResponseDto })
  @ApiBadRequestResponse({
    description: 'The medical record ID or request body is invalid.',
  })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only ADMIN or CLINIC_ADMIN can create a prescription.',
  })
  @ApiNotFoundResponse({ description: 'The medical record was not found.' })
  @ApiConflictResponse({
    description: 'This medical record already has a prescription.',
  })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  create(
    @Param('medicalRecordId', ParseMedicalRecordIdPipe) medicalRecordId: string,
    @Req() request: RequestWithUser,
    @Body(createBodyPipe) dto: Readonly<CreatePrescriptionDto>,
  ): Promise<PrescriptionDto> {
    return this.prescriptions.create(medicalRecordId, dto, request.user);
  }

  @Patch('prescriptions/:id')
  @Roles(...writeRoles)
  @UseGuards(PatchPrescriptionBodyGuard)
  @ApiOperation({
    summary: 'Update prescription information',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501. Send at least one of instructions or issued_at. Omitted fields keep their values. medical_record_id cannot be changed.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ type: UpdatePrescriptionDto })
  @ApiOkResponse({ type: UpdatedPrescriptionResponseDto })
  @ApiBadRequestResponse({
    description:
      'The prescription ID is invalid, the body is empty, or a field is invalid.',
  })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only ADMIN or CLINIC_ADMIN can update a prescription.',
  })
  @ApiNotFoundResponse({ description: 'The prescription was not found.' })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  update(
    @Param('id', ParsePrescriptionIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body(updateBodyPipe) dto: Readonly<UpdatePrescriptionDto>,
  ): Promise<PrescriptionDto> {
    return this.prescriptions.update(id, dto, request.user);
  }

  @Delete('prescriptions/:id')
  @Roles(...writeRoles)
  @ApiOperation({
    summary: 'Delete a prescription',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ type: DeletedPrescriptionResponseDto })
  @ApiBadRequestResponse({ description: 'The prescription ID is invalid.' })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only ADMIN or CLINIC_ADMIN can delete a prescription.',
  })
  @ApiNotFoundResponse({ description: 'The prescription was not found.' })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  remove(
    @Param('id', ParsePrescriptionIdPipe) id: string,
    @Req() request: RequestWithUser,
  ): Promise<null> {
    return this.prescriptions.remove(id, request.user);
  }
}
