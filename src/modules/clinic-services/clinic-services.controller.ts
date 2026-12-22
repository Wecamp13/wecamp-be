import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { RequestWithOptionalUser } from '../../common/types/request-with-user.type.js';
import { ClinicsAuthReader } from '../clinics/clinics-auth.reader.js';
import { ClinicServicesService } from './clinic-services.service.js';
import { CreateClinicServiceDto } from './dto/create-clinic-service.dto.js';
import { UpdateClinicServiceDto } from './dto/update-clinic-service.dto.js';
import {
  ClinicServiceDetailsResponseDto,
  ClinicServiceListResponseDto,
  type ClinicServiceResponseDto,
} from './dto/clinic-service-response.dto.js';
import { ClinicServicesQueryDto } from './dto/clinic-services-query.dto.js';
import { ParseClinicIdPipe } from './parse-clinic-id.pipe.js';
import { ParseClinicServiceIdPipe } from './parse-clinic-service-id.pipe.js';
import { ClinicAssignmentGuard } from './guards/clinic-assignment.guard.js';
import { PatchClinicServiceBodyGuard } from './guards/patch-clinic-service-body.guard.js';
import { ClinicServiceStatusService } from './clinic-service-status.service.js';
import { UpdateClinicServiceStatusDto } from './dto/update-clinic-service-status.dto.js';
import { ClinicServiceStatusResponseDto } from './dto/clinic-service-status-response.dto.js';
import type { ClinicServiceStatusResponse } from './clinic-service-status.service.js';

@ApiTags('Clinic Services')
@Controller('clinics')
export class ClinicServicesController {
  constructor(
    private readonly clinicServices: ClinicServicesService,
    private readonly authReader: ClinicsAuthReader,
    private readonly serviceStatus: ClinicServiceStatusService,
  ) {}

  @Public()
  @Get(':clinicId/services')
  @ApiOperation({ summary: 'Get active services for a clinic' })
  @ApiParam({
    name: 'clinicId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({
    description:
      'Paginated active services belonging to the clinic.',
    type: ClinicServiceListResponseDto,
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 10,
    maximum: 100,
  })
  @ApiBadRequestResponse({
    description: 'The clinic ID or pagination query is invalid.',
  })
  @ApiNotFoundResponse({ description: 'The clinic was not found.' })
  async findActiveByClinic(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Query() query: ClinicServicesQueryDto,
    @Req() request: RequestWithOptionalUser,
  ): Promise<PaginationResult<ClinicServiceResponseDto>> {
    const requester = await this.authReader.read(request);
    return this.clinicServices.findActiveByClinic(clinicId, query, requester);
  }

  @Public()
  @Get(':clinicId/services/:serviceId')
  @ApiOperation({ summary: 'Get an active service for a clinic' })
  @ApiParam({
    name: 'clinicId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiParam({
    name: 'serviceId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({
    description: 'Full details of the active service belonging to the clinic.',
    type: ClinicServiceDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The clinic ID or service ID is not a valid UUID.',
  })
  @ApiNotFoundResponse({
    description: 'The clinic or service was not found or is not visible.',
  })
  async findActiveOneByClinic(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('serviceId', ParseClinicServiceIdPipe) serviceId: string,
    @Req() request: RequestWithOptionalUser,
  ): Promise<ClinicServiceResponseDto> {
    const requester = await this.authReader.read(request);
    return this.clinicServices.findActiveOneByClinic(
      clinicId,
      serviceId,
      requester,
    );
  }

  @Post(':clinicId/services')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @UseGuards(ClinicAssignmentGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a service for a clinic' })
  @ApiParam({
    name: 'clinicId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiCreatedResponse({
    description: 'The service was created for the specified clinic.',
    type: ClinicServiceDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The clinic ID or service fields are invalid.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'The caller is not an ADMIN or assigned CLINIC_ADMIN.',
  })
  @ApiNotFoundResponse({ description: 'The clinic was not found.' })
  create(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Body() dto: CreateClinicServiceDto,
    @Req() request: RequestWithUser,
  ): Promise<ClinicServiceResponseDto> {
    return this.clinicServices.createForClinic(
      clinicId,
      dto,
      request.user,
    );
  }

  @Patch(':clinicId/services/:serviceId')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @UseGuards(ClinicAssignmentGuard, PatchClinicServiceBodyGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update editable service fields for a clinic' })
  @ApiParam({
    name: 'clinicId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiParam({
    name: 'serviceId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({
    description: 'The updated service belonging to the clinic.',
    type: ClinicServiceDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'A path ID or service field is invalid, or the body contains immutable fields.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'The caller is not an ADMIN or assigned CLINIC_ADMIN.',
  })
  @ApiNotFoundResponse({
    description: 'The service was not found in the requested clinic.',
  })
  update(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('serviceId', ParseClinicServiceIdPipe) serviceId: string,
    @Body() dto: UpdateClinicServiceDto,
    @Req() request: RequestWithUser,
  ): Promise<ClinicServiceResponseDto> {
    return this.clinicServices.updateForClinic(
      clinicId,
      serviceId,
      dto,
      request.user,
    );
  }

  @Patch(':clinicId/services/:serviceId/status')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @UseGuards(ClinicAssignmentGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Activate or deactivate a clinic service',
    description:
      'ADMIN can manage any clinic. CLINIC_ADMIN can manage only assigned clinics. ' +
      'Deactivation is rejected while PENDING or CONFIRMED appointments exist.',
  })
  @ApiParam({ name: 'clinicId', schema: { type: 'string', format: 'uuid' } })
  @ApiParam({ name: 'serviceId', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'The clinic service status was updated.',
    type: ClinicServiceStatusResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid clinic/service ID or is_active value.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({ description: 'The caller is not assigned to this clinic.' })
  @ApiNotFoundResponse({ description: 'The service does not belong to this clinic.' })
  @ApiConflictResponse({ description: 'The service has active appointments.' })
  @ApiInternalServerErrorResponse({ description: 'Unexpected server error.' })
  updateStatus(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('serviceId', ParseClinicServiceIdPipe) serviceId: string,
    @Body() body: UpdateClinicServiceStatusDto,
    @Req() request: RequestWithUser,
  ): Promise<ClinicServiceStatusResponse> {
    return this.serviceStatus.updateStatus(
      clinicId,
      serviceId,
      body.is_active,
      request.user,
    );
  }

  @Delete(':clinicId/services/:serviceId')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @UseGuards(ClinicAssignmentGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Soft-delete a service belonging to a clinic' })
  @ApiParam({
    name: 'clinicId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiParam({
    name: 'serviceId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiBadRequestResponse({ description: 'A path ID is not a valid UUID.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'The caller is not an ADMIN or assigned CLINIC_ADMIN.',
  })
  @ApiNotFoundResponse({
    description: 'The service was not found in the requested clinic.',
  })
  @ApiConflictResponse({
    description:
      'The service has PENDING or CONFIRMED appointments and cannot be removed.',
  })
  delete(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('serviceId', ParseClinicServiceIdPipe) serviceId: string,
    @Req() request: RequestWithUser,
  ): Promise<null> {
    return this.clinicServices.deleteForClinic(
      clinicId,
      serviceId,
      request.user,
    );
  }
}
