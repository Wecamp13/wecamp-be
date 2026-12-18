import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseFilters,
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import type {
  RequestWithOptionalUser,
  RequestWithUser,
} from '../../common/types/request-with-user.type.js';
import { ClinicsAccessExceptionFilter } from './clinics-access-exception.filter.js';
import { ClinicsAuthReader } from './clinics-auth.reader.js';
import { ClinicsQueryExceptionFilter } from './clinics-query-exception.filter.js';
import { ClinicsService } from './clinics.service.js';
import { ClinicServiceStatusService } from './clinic-service-status.service.js';
import { CreateClinicDto } from './dto/create-clinic.dto.js';
import { UpdateClinicDto } from './dto/update-clinic.dto.js';
import { UpdateClinicStatusDto } from './dto/update-clinic-status.dto.js';
import { UpdateClinicServiceStatusDto } from './dto/update-clinic-service-status.dto.js';
import { ClinicServiceStatusResponseDto } from './dto/clinic-service-status-response.dto.js';
import type { ClinicListItemDto } from './dto/clinic-list-item.dto.js';
import {
  ClinicDetailsResponseDto,
  ClinicListResponseDto,
} from './dto/clinic-list-item.dto.js';
import { ClinicListQueryDto } from './dto/clinic-list-query.dto.js';
import { ParseClinicIdPipe } from './parse-clinic-id.pipe.js';
import { ClinicRegisterDto } from './dto/clinic-register.dto.js';
import type { ClinicServiceStatusResponse } from './clinic-service-status.service.js';

@ApiTags('Clinics')
@Controller('clinics')
export class ClinicsController {
  constructor(
    private readonly clinicsService: ClinicsService,
    private readonly clinicsAuthReader: ClinicsAuthReader,
    private readonly clinicServiceStatusService: ClinicServiceStatusService,
  ) {}

  @Public()
  @Get()
  @UseFilters(ClinicsQueryExceptionFilter)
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

  @Public()
  @Get(':id')
  @UseFilters(ClinicsQueryExceptionFilter)
  @ApiOperation({
    summary: 'Xem chi tiết phòng khám',
    description:
      'Công khai. Token Bearer hợp lệ của ADMIN thấy cả phòng khám ngừng hoạt động. ' +
      'Người gọi ẩn danh, CUSTOMER, CLINIC_ADMIN, hoặc token thiếu hay không hợp lệ chỉ thấy phòng khám đang hoạt động. ' +
      'Phòng khám đã xóa hoặc không tồn tại trả về 404.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Chi tiết phòng khám.',
    type: ClinicDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'ID phòng khám không hợp lệ.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám.',
  })
  async findOne(
    @Param('id', ParseClinicIdPipe) id: string,
    @Req() request: RequestWithOptionalUser,
  ): Promise<ClinicListItemDto> {
    request.user = await this.clinicsAuthReader.read(request);
    return this.clinicsService.findOne(id, request.user);
  }

  @Post()
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tạo phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Tạo một phòng khám với hồ sơ hợp lệ. ' +
      'Không nhận is_active; phòng khám mới luôn đang hoạt động.',
  })
  @ApiCreatedResponse({
    description: 'Phòng khám đã được tạo.',
    type: ClinicDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Dữ liệu phòng khám không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được tạo phòng khám.',
  })
  create(@Body() body: CreateClinicDto): Promise<ClinicListItemDto> {
    return this.clinicsService.create(body);
  }

  @Patch(':id')
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cập nhật phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Cập nhật một phần hồ sơ phòng khám. ' +
      'Trường không gửi giữ nguyên. Không đổi is_active. ' +
      'Phòng khám ngừng hoạt động vẫn cập nhật được. ' +
      'Phòng khám đã xóa hoặc không tồn tại trả về 404.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Phòng khám đã được cập nhật.',
    type: ClinicDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'ID hoặc dữ liệu phòng khám không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được cập nhật phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám.',
  })
  update(
    @Param('id', ParseClinicIdPipe) id: string,
    @Body() body: UpdateClinicDto,
  ): Promise<ClinicListItemDto> {
    return this.clinicsService.update(id, body);
  }

  @Patch(':id/status')
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Đổi trạng thái phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Đặt is_active thành true hoặc false. ' +
      'Không đổi các cột hồ sơ khác. ' +
      'Phòng khám đang ngừng hoạt động có thể được kích hoạt lại. ' +
      'Phòng khám đã xóa hoặc không tồn tại trả về 404.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Trạng thái phòng khám đã được cập nhật.',
    type: ClinicDetailsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'ID hoặc trạng thái phòng khám không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò ADMIN được đổi trạng thái phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám.',
  })
  updateStatus(
    @Param('id', ParseClinicIdPipe) id: string,
    @Body() body: UpdateClinicStatusDto,
  ): Promise<ClinicListItemDto> {
    return this.clinicsService.updateStatus(id, body);
  }

  @Post('register')
  @Roles(RoleEnum.CUSTOMER)
  @ApiBearerAuth()
  register(@Req() req: RequestWithUser, @Body() body: ClinicRegisterDto) {
    return this.clinicsService.register(req.user.sub, body);
  }

  @Patch(':clinicId/services/:serviceId/status')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Đổi trạng thái dịch vụ của phòng khám',
    description:
      'ADMIN có quyền trên toàn hệ thống. CLINIC_ADMIN chỉ có quyền với phòng khám được phân công. ' +
      'Không thể ngừng dịch vụ khi còn lịch hẹn PENDING hoặc CONFIRMED.',
  })
  @ApiParam({ name: 'clinicId', schema: { type: 'string', format: 'uuid' } })
  @ApiParam({ name: 'serviceId', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Trạng thái dịch vụ đã được cập nhật.',
    type: ClinicServiceStatusResponseDto,
  })
  @ApiBadRequestResponse({ description: 'ID hoặc is_active không hợp lệ.' })
  @ApiUnauthorizedResponse({ description: 'Bạn chưa đăng nhập hoặc phiên không hợp lệ.' })
  @ApiForbiddenResponse({ description: 'Bạn không được phân công quản lý phòng khám này.' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy dịch vụ trong phòng khám này.' })
  @ApiConflictResponse({ description: 'Dịch vụ còn lịch hẹn đang giữ chỗ.' })
  @ApiInternalServerErrorResponse({ description: 'Lỗi máy chủ không mong đợi.' })
  updateClinicServiceStatus(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('serviceId', ParseUUIDPipe) serviceId: string,
    @Body() body: UpdateClinicServiceStatusDto,
    @Req() request: RequestWithUser,
  ): Promise<ClinicServiceStatusResponse> {
    return this.clinicServiceStatusService.updateStatus(
      clinicId,
      serviceId,
      body.is_active,
      request.user,
    );
  }
  }
}
