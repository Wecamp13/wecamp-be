import { Controller, Get, Query, Req, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import type { RequestWithOptionalUser } from '../../common/types/request-with-user.type.js';
import { ClinicsAuthReader } from './clinics-auth.reader.js';
import { ClinicsQueryExceptionFilter } from './clinics-query-exception.filter.js';
import { ClinicsService } from './clinics.service.js';
import type { ClinicListItemDto } from './dto/clinic-list-item.dto.js';
import { ClinicListResponseDto } from './dto/clinic-list-item.dto.js';
import { ClinicListQueryDto } from './dto/clinic-list-query.dto.js';

@ApiTags('Clinics')
@UseFilters(ClinicsQueryExceptionFilter)
@Controller('clinics')
export class ClinicsController {
  constructor(
    private readonly clinicsService: ClinicsService,
    private readonly clinicsAuthReader: ClinicsAuthReader,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Lấy danh sách phòng khám',
    description:
      'Công khai. Token Bearer hợp lệ của ADMIN thấy cả phòng khám ngừng hoạt động. ' +
      'Người gọi ẩn danh, CUSTOMER, CLINIC_ADMIN, hoặc token thiếu hay không hợp lệ chỉ thấy phòng khám đang hoạt động. ' +
      'Không trả phòng khám đã xóa. Sắp xếp theo name, city hoặc created_at.',
  })
  @ApiOkResponse({
    description: 'Danh sách phòng khám có phân trang. Danh sách có thể rỗng.',
    type: ClinicListResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Tham số phân trang hoặc sắp xếp không hợp lệ.',
  })
  async findAll(
    @Query() query: ClinicListQueryDto,
    @Req() request: RequestWithOptionalUser,
  ): Promise<PaginationResult<ClinicListItemDto>> {
    request.user = await this.clinicsAuthReader.read(request);
    return this.clinicsService.findAll(query, request.user);
  }
}
