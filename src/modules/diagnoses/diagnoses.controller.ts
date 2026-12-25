import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { DiagnosesService } from './diagnoses.service.js';
import { CreateDiagnosisDto } from './dto/create-diagnosis.dto.js';
import { UpdateDiagnosisDto } from './dto/update-diagnosis.dto.js';

@ApiTags('Diagnoses')
@ApiBearerAuth()
@Controller()
export class DiagnosesController {
  constructor(private readonly diagnosesService: DiagnosesService) {}

  @Get('medical-records/:medicalRecordId/diagnoses')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({ summary: 'Lấy danh sách chẩn đoán của hồ sơ bệnh án' })
  @ApiParam({ name: 'medicalRecordId', description: 'ID của hồ sơ bệnh án' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Lấy danh sách chẩn đoán thành công.',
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
    description: 'Bạn không có quyền xem chẩn đoán.',
  })
  findAll(
    @Req() req: RequestWithUser,
    @Param('medicalRecordId', ParseUUIDPipe) medicalRecordId: string,
  ) {
    return this.diagnosesService.findAll(req.user, medicalRecordId);
  }

  @Post('medical-records/:medicalRecordId/diagnoses')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Thêm chẩn đoán cho hồ sơ bệnh án' })
  @ApiParam({ name: 'medicalRecordId', description: 'ID của hồ sơ bệnh án' })
  @ApiBody({ type: CreateDiagnosisDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Thêm chẩn đoán thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dữ liệu chẩn đoán không hợp lệ.',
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
    description: 'Bạn không có quyền thêm chẩn đoán.',
  })
  create(
    @Req() req: RequestWithUser,
    @Param('medicalRecordId', ParseUUIDPipe) medicalRecordId: string,
    @Body() createDiagnosisDto: CreateDiagnosisDto,
  ) {
    return this.diagnosesService.create(
      req.user,
      medicalRecordId,
      createDiagnosisDto,
    );
  }

  @Patch('diagnoses/:id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Cập nhật chẩn đoán' })
  @ApiParam({ name: 'id', description: 'ID của chẩn đoán' })
  @ApiBody({ type: UpdateDiagnosisDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cập nhật chẩn đoán thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dữ liệu cập nhật không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Không tìm thấy chẩn đoán.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền cập nhật chẩn đoán.',
  })
  update(
    @Req() req: RequestWithUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDiagnosisDto: UpdateDiagnosisDto,
  ) {
    return this.diagnosesService.update(req.user, id, updateDiagnosisDto);
  }

  @Delete('diagnoses/:id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xóa chẩn đoán' })
  @ApiParam({ name: 'id', description: 'ID của chẩn đoán' })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Xóa chẩn đoán thành công.',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Không tìm thấy chẩn đoán.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền xóa chẩn đoán.',
  })
  remove(@Req() req: RequestWithUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.diagnosesService.remove(req.user, id);
  }
}
