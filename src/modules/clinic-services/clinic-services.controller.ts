import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ClinicServicesService } from './clinic-services.service.js';
import {
  ClinicServiceDetailsResponseDto,
  ClinicServiceListResponseDto,
  type ClinicServiceResponseDto,
} from './dto/clinic-service-response.dto.js';
import { ParseClinicIdPipe } from './parse-clinic-id.pipe.js';
import { ParseClinicServiceIdPipe } from './parse-clinic-service-id.pipe.js';

@ApiTags('Clinic Services')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicServicesController {
  constructor(private readonly clinicServices: ClinicServicesService) {}

  @Get(':clinicId/services')
  @ApiOperation({ summary: 'Get active services for a clinic' })
  @ApiParam({
    name: 'clinicId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({
    description:
      'Active services belonging to the clinic, or an empty array when none are active.',
    type: ClinicServiceListResponseDto,
  })
  @ApiBadRequestResponse({ description: 'The clinic ID is not a valid UUID.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiNotFoundResponse({ description: 'The clinic was not found.' })
  findActiveByClinic(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
  ): Promise<ClinicServiceResponseDto[]> {
    return this.clinicServices.findActiveByClinic(clinicId);
  }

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
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiNotFoundResponse({
    description: 'The clinic or service was not found or is not visible.',
  })
  findActiveOneByClinic(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('serviceId', ParseClinicServiceIdPipe) serviceId: string,
  ): Promise<ClinicServiceResponseDto> {
    return this.clinicServices.findActiveOneByClinic(clinicId, serviceId);
  }
}
