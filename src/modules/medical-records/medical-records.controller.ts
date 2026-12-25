import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { CreateRecordDto } from './dto/create-record.dto.js';
import { QueryRecordDto } from './dto/query-record.dto.js';
import { UpdateRecordDto } from './dto/update-record.dto.js';
import { MedicalRecordsService } from './medical-records.service.js';

@ApiTags('Medical records')
@ApiBearerAuth()
@Controller()
export class MedicalRecordsController {
  constructor(private readonly medicalRecordsService: MedicalRecordsService) {}

  @Get('medical-records')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({ summary: 'Lấy danh sách hồ sơ bệnh án' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Lấy danh sách hồ sơ bệnh án thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Tham số lọc, sắp xếp hoặc phân trang không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền xem hồ sơ bệnh án.',
  })
  findAll(@Req() req: RequestWithUser, @Query() query: QueryRecordDto) {
    return this.medicalRecordsService.list(req.user, query);
  }

  @Get('medical-records/:id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({ summary: 'Lấy thông tin hồ sơ bệnh án theo ID' })
  @ApiParam({ name: 'id', description: 'ID của hồ sơ bệnh án' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Lấy thông tin hồ sơ bệnh án thành công.',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Không tìm thấy hồ sơ bệnh án.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền xem hồ sơ bệnh án.',
  })
  findOne(@Req() req: RequestWithUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.medicalRecordsService.detail(req.user, id);
  }

  @Get('appointments/:appointmentId/medical-record')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Lấy hồ sơ bệnh án theo ID lịch hẹn',
  })
  @ApiParam({ name: 'appointmentId', description: 'ID của lịch hẹn' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Lấy thông tin hồ sơ bệnh án thành công.',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Không tìm thấy hồ sơ bệnh án.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền xem hồ sơ bệnh án.',
  })
  findByAppointment(
    @Req() req: RequestWithUser,
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
  ) {
    return this.medicalRecordsService.byAppointment(req.user, appointmentId);
  }

  @Post('appointments/:appointmentId/medical-record')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Tạo hồ sơ bệnh án cho lịch hẹn đã hoàn thành' })
  @ApiParam({ name: 'appointmentId', description: 'ID của lịch hẹn' })
  @ApiBody({ type: CreateRecordDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Tạo hồ sơ bệnh án thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dữ liệu tạo hồ sơ bệnh án không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Không tìm thấy lịch hẹn.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Lịch hẹn chưa hoàn thành hoặc đã có hồ sơ bệnh án.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền tạo hồ sơ bệnh án.',
  })
  create(
    @Req() req: RequestWithUser,
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() createRecordDto: CreateRecordDto,
  ) {
    return this.medicalRecordsService.create(
      req.user,
      appointmentId,
      createRecordDto,
    );
  }

  @Patch('medical-records/:id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Cập nhật hồ sơ bệnh án' })
  @ApiParam({ name: 'id', description: 'ID của hồ sơ bệnh án' })
  @ApiBody({ type: UpdateRecordDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cập nhật hồ sơ bệnh án thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dữ liệu cập nhật không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Không tìm thấy hồ sơ bệnh án.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền cập nhật hồ sơ bệnh án.',
  })
  update(
    @Req() req: RequestWithUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateRecordDto: UpdateRecordDto,
  ) {
    return this.medicalRecordsService.update(req.user, id, updateRecordDto);
  }
}
