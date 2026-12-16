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
import type { ClinicServiceResponseDto } from './dto/clinic-service-response.dto.js';
import { ClinicServiceListResponseDto } from './dto/clinic-service-response.dto.js';
import { ParseClinicIdPipe } from './parse-clinic-id.pipe.js';
import { ClinicServicesService } from './clinic-services.service.js';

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
}
