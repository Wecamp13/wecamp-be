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
  UseFilters,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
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
import { CreateClinicDto } from './dto/create-clinic.dto.js';
import { UpdateClinicDto } from './dto/update-clinic.dto.js';
import { UpdateClinicStatusDto } from './dto/update-clinic-status.dto.js';
import type { ClinicListItemDto } from './dto/clinic-list-item.dto.js';
import {
  ClinicDetailsResponseDto,
  ClinicListResponseDto,
} from './dto/clinic-list-item.dto.js';
import { ClinicListQueryDto } from './dto/clinic-list-query.dto.js';
import { ClinicAdminsQueryDto } from './dto/clinic-admins-query.dto.js';
import type { ClinicAdminListItemDto } from './dto/clinic-admin-list-item.dto.js';
import { ClinicAdminListResponseDto } from './dto/clinic-admin-list-item.dto.js';
import { AssignClinicAdminDto } from './dto/assign-clinic-admin.dto.js';
import { ClinicAdminAssignmentResponseDto } from './dto/clinic-admin-assignment-response.dto.js';
import { ParseClinicIdPipe } from './parse-clinic-id.pipe.js';
import { ParseUserIdPipe } from './parse-user-id.pipe.js';
import { ClinicRegisterDto } from './dto/clinic-register.dto.js';
import { ClinicListPublicDto } from './dto/clinic-list-public.dto.js';

@ApiTags('Clinics')
@Controller('clinics')
export class ClinicsController {
  constructor(
    private readonly clinicsService: ClinicsService,
    private readonly clinicsAuthReader: ClinicsAuthReader,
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

  // public
  @Public()
  @Get('public')
  @ApiOperation({
    summary: 'Lấy danh sách tất cả phòng khám',
  })
  getPublic(@Query() query: ClinicListPublicDto) {
    return this.clinicsService.getPublic(query);
  }

  // Declared before GET :id so "assigned" is not read as a clinic id.
  @Get('assigned')
  @Roles(RoleEnum.CLINIC_ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter, ClinicsQueryExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lấy danh sách phòng khám được phân công',
    description:
      'Chỉ tài khoản CLINIC_ADMIN. Trả về các phòng khám mà người gọi được phân công trong clinic_admins, ' +
      'kể cả phòng khám ngừng hoạt động. Không trả phòng khám đã xóa. ' +
      'Sắp xếp theo name, city hoặc created_at. Danh sách có thể rỗng.',
  })
  @ApiOkResponse({
    description:
      'Danh sách phòng khám được phân công có phân trang. Danh sách có thể rỗng.',
    type: ClinicListResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Tham số phân trang hoặc sắp xếp không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò CLINIC_ADMIN được xem danh sách phòng khám được phân công.',
  })
  findAssigned(
    @Query() query: ClinicListQueryDto,
    @Req() request: RequestWithUser,
  ): Promise<PaginationResult<ClinicListItemDto>> {
    return this.clinicsService.findAssigned(query, request.user.sub);
  }

  @Get(':clinicId/admins')
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter, ClinicsQueryExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lấy danh sách quản trị viên phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Trả về phân công clinic_admins của phòng khám, ' +
      'kèm email, họ tên, số điện thoại và ảnh đại diện. Không trả password_hash. ' +
      'Phòng khám ngừng hoạt động vẫn xem được. ' +
      'Phòng khám đã xóa hoặc không tồn tại trả về 404. Danh sách có thể rỗng.',
  })
  @ApiParam({ name: 'clinicId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'page', required: true, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: true, type: Number, example: 10 })
  @ApiOkResponse({
    description:
      'Danh sách quản trị viên phòng khám có phân trang. Danh sách có thể rỗng.',
    type: ClinicAdminListResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'ID phòng khám hoặc tham số phân trang không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò ADMIN được xem danh sách quản trị viên phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám.',
  })
  findAdmins(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Query() query: ClinicAdminsQueryDto,
  ): Promise<PaginationResult<ClinicAdminListItemDto>> {
    return this.clinicsService.findAdmins(clinicId, query);
  }

  @Post(':clinicId/admins')
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Gán quản trị viên phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Gán một người dùng hiện có làm quản trị viên của phòng khám. ' +
      'Máy chủ ghi joined_at. Nếu người dùng chưa có vai trò CLINIC_ADMIN, vai trò đó được thêm trong cùng giao dịch. ' +
      'Không tạo người dùng mới và không xóa vai trò khác. ' +
      'Người dùng đã được gán cho phòng khám này hoặc phòng khám khác trả về 409. ' +
      'Phòng khám đã xóa hoặc không tồn tại, hoặc người dùng không tồn tại, trả về 404. ' +
      'Không trả password_hash.',
  })
  @ApiParam({ name: 'clinicId', schema: { type: 'string', format: 'uuid' } })
  @ApiCreatedResponse({
    description: 'Quản trị viên đã được gán cho phòng khám.',
    type: ClinicAdminAssignmentResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'ID phòng khám hoặc dữ liệu gán không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò ADMIN được gán quản trị viên phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám hoặc người dùng.',
  })
  @ApiConflictResponse({
    description:
      'Người dùng đã được gán làm quản trị viên của phòng khám này hoặc phòng khám khác.',
  })
  assignAdmin(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Body() body: AssignClinicAdminDto,
  ): Promise<ClinicAdminListItemDto> {
    return this.clinicsService.assignAdmin(clinicId, body);
  }

  @Delete(':clinicId/admins/:userId')
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Gỡ quản trị viên phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Xóa đúng một dòng clinic_admins của phòng khám và người dùng. ' +
      'Không xóa tài khoản người dùng và không gỡ vai trò CLINIC_ADMIN. ' +
      'Phân công ở phòng khám khác giữ nguyên. ' +
      'Phòng khám đã xóa hoặc không tồn tại, hoặc phân công không tồn tại, trả về 404.',
  })
  @ApiParam({ name: 'clinicId', schema: { type: 'string', format: 'uuid' } })
  @ApiParam({ name: 'userId', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Phân công quản trị viên phòng khám đã được gỡ.',
    schema: {
      type: 'object',
      required: ['code', 'message', 'data'],
      properties: {
        code: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Success' },
        data: { type: 'object', nullable: true, example: null },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'ID phòng khám hoặc ID người dùng không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò ADMIN được gỡ quản trị viên phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám hoặc phân công quản trị viên.',
  })
  removeAdmin(
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    @Param('userId', ParseUserIdPipe) userId: string,
  ): Promise<null> {
    return this.clinicsService.removeAdmin(clinicId, userId);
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
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cập nhật phòng khám',
    description:
      'ADMIN cập nhật được mọi phòng khám chưa xóa, kể cả phòng khám ngừng hoạt động. ' +
      'CLINIC_ADMIN chỉ cập nhật được phòng khám được phân công trong clinic_admins. ' +
      'Cập nhật một phần hồ sơ phòng khám. Trường không gửi giữ nguyên. Không đổi is_active. ' +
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
    description:
      'Chỉ ADMIN hoặc CLINIC_ADMIN được phân công mới được cập nhật phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám.',
  })
  update(
    @Param('id', ParseClinicIdPipe) id: string,
    @Body() body: UpdateClinicDto,
    @Req() request: RequestWithUser,
  ): Promise<ClinicListItemDto> {
    return this.clinicsService.update(id, body, request.user);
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

  @Delete(':id')
  @Roles(RoleEnum.ADMIN)
  @UseFilters(ClinicsAccessExceptionFilter)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Xóa mềm phòng khám',
    description:
      'Chỉ tài khoản ADMIN. Đánh dấu phòng khám đã xóa bằng deleted_at. ' +
      'Dịch vụ, lịch hẹn, phân công quản trị viên và lịch sử tiêm vẫn được giữ. ' +
      'Phòng khám đã xóa hoặc không tồn tại trả về 404.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Phòng khám đã được xóa.',
    schema: {
      type: 'object',
      required: ['code', 'message', 'data'],
      properties: {
        code: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Success' },
        data: { type: 'object', nullable: true, example: null },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'ID phòng khám không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được xóa phòng khám.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy phòng khám.',
  })
  remove(@Param('id', ParseClinicIdPipe) id: string): Promise<null> {
    return this.clinicsService.remove(id);
  }

  @Post('register')
  @Roles(RoleEnum.CUSTOMER)
  @ApiBearerAuth()
  register(@Req() req: RequestWithUser, @Body() body: ClinicRegisterDto) {
    return this.clinicsService.register(req.user.sub, body);
  }
}
