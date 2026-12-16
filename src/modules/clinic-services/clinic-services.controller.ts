import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { ClinicServicesService } from './clinic-services.service.js';
import {
  ClinicServiceListResponseDto,
  type ClinicServiceResponseDto,
} from './dto/clinic-service-response.dto.js';
import { ClinicServicesQueryDto } from './dto/clinic-services-query.dto.js';
import { ParseClinicIdPipe } from './parse-clinic-id.pipe.js';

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
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiNotFoundResponse({ description: 'The clinic was not found.' })
  findActiveByClinic(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Query() query: ClinicServicesQueryDto,
  ): Promise<PaginationResult<ClinicServiceResponseDto>> {
    return this.clinicServices.findActiveByClinic(clinicId, query);
  }
}
