import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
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
import { ParsePetIdPipe } from '../pets/parse-pet-id.pipe.js';
import {
  QueryPetVaccinationHistoryDto,
  QueryVaccinationDto,
} from './dto/query-vaccination.dto.js';
import {
  VaccinationListResponseDto,
  PetVaccinationHistoryResponseDto,
  type PetVaccinationHistoryDto,
  type VaccinationListDto,
} from './dto/vaccination-list-item.dto.js';
import { VaccinationsService } from './vaccinations.service.js';
import {
  QueryVaccinationDetailsDto,
  VaccinationDetailsResponseDto,
  type VaccinationDetailsDto,
} from './dto/vaccination-details.dto.js';
import { ParseVaccinationIdPipe } from './parse-vaccination-id.pipe.js';
import { CreateVaccinationDto } from './dto/create-vaccination.dto.js';
import { UpdateVaccinationDto } from './dto/update-vaccination.dto.js';
import {
  UpdatedVaccinationResponseDto,
  VaccinationWriteResponseDto,
  type VaccinationWriteDto,
} from './dto/vaccination-write-response.dto.js';

function vaccinationPipe(expectedType: new () => object) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    stopAtFirstError: true,
    exceptionFactory(errors) {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation)
          error.constraints.whitelistValidation =
            expectedType === CreateVaccinationDto ||
            expectedType === UpdateVaccinationDto
              ? 'validation.vaccinations.unexpected_field'
              : 'validation.vaccinations.unexpected_query';
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}

@ApiTags('Vaccinations')
@ApiBearerAuth()
@Controller('vaccinations')
export class VaccinationsController {
  constructor(private readonly vaccinations: VaccinationsService) {}
  @Get()
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Xem danh sách tiêm chủng',
    description:
      'Tài khoản nhiều vai trò phải chọn scope. mine xem thú cưng của mình, clinic xem bản ghi của các phòng khám được phân công, all dành cho ADMIN. Bộ lọc ngoài phạm vi trả về danh sách rỗng.',
  })
  @ApiQuery({ type: QueryVaccinationDto })
  @ApiOkResponse({ type: VaccinationListResponseDto })
  @ApiBadRequestResponse({
    description: 'Bộ lọc không hợp lệ hoặc thiếu scope khi có nhiều vai trò.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({ description: 'Không có quyền xem phạm vi đã chọn.' })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  findAll(
    @Req() request: RequestWithUser,
    @Query(vaccinationPipe(QueryVaccinationDto))
    query: Readonly<QueryVaccinationDto>,
  ): Promise<VaccinationListDto> {
    return this.vaccinations.findAll(request.user, query);
  }

  @Get(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Xem chi tiết bản ghi tiêm chủng',
    description:
      'Tài khoản nhiều vai trò phải chọn scope. Quyền sửa và xóa được tính theo phạm vi đang xem.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({ type: QueryVaccinationDetailsDto })
  @ApiOkResponse({ type: VaccinationDetailsResponseDto })
  @ApiBadRequestResponse({
    description:
      'Mã hoặc tham số không hợp lệ, hoặc thiếu scope khi có nhiều vai trò.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({ description: 'Không có quyền xem phạm vi đã chọn.' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy bản ghi tiêm chủng trong phạm vi được phép.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  findOne(
    @Req() request: RequestWithUser,
    @Param('id', ParseVaccinationIdPipe) id: string,
    @Query(vaccinationPipe(QueryVaccinationDetailsDto))
    query: Readonly<QueryVaccinationDetailsDto>,
  ): Promise<VaccinationDetailsDto> {
    return this.vaccinations.findOne(request.user, id, query.scope);
  }

  @Patch(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Cập nhật một phần bản ghi tiêm chủng',
    description:
      'Tài khoản nhiều vai trò phải chọn scope. Gửi ít nhất một trường. Đổi ngày tiêm mà không gửi next_due_at sẽ xóa ngày nhắc cũ. Gửi null để xóa trường tùy chọn. Không được đổi thú cưng, bệnh án, nguồn hoặc phòng khám ghi nhận. Chỉ ADMIN được sửa lịch sử khi thú cưng đã xóa hoặc phòng khám ghi nhận đã ngừng hoạt động.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({ type: QueryVaccinationDetailsDto })
  @ApiBody({
    type: UpdateVaccinationDto,
    examples: {
      notes: { value: { notes: 'Đã đối chiếu sổ tiêm.' } },
      changeDate: {
        value: { administered_at: '2026-12-15', next_due_at: '2027-12-15' },
      },
      clear: { value: { next_due_at: null, batch_number: null } },
    },
  })
  @ApiOkResponse({ type: UpdatedVaccinationResponseDto })
  @ApiBadRequestResponse({
    description: 'Dữ liệu trống, không hợp lệ hoặc chứa trường bị khóa.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Không có quyền sử dụng scope hoặc sửa bản ghi.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy bản ghi trong phạm vi được xem.',
  })
  @ApiConflictResponse({
    description: 'Trùng mũi tiêm hoặc bản ghi vừa được cập nhật.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  update(
    @Req() request: RequestWithUser,
    @Param('id', ParseVaccinationIdPipe) id: string,
    @Query(vaccinationPipe(QueryVaccinationDetailsDto))
    query: Readonly<QueryVaccinationDetailsDto>,
    @Body(vaccinationPipe(UpdateVaccinationDto))
    dto: Readonly<UpdateVaccinationDto>,
  ): Promise<VaccinationWriteDto> {
    return this.vaccinations.update(request.user, id, query.scope, dto);
  }

  @Delete(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa mềm bản ghi tiêm chủng',
    description:
      'Tài khoản nhiều vai trò phải chọn scope. CUSTOMER chỉ xóa mũi tự khai do mình tạo cho thú cưng còn hoạt động của mình. CLINIC_ADMIN chỉ xóa mũi do phòng khám mình quản lý ghi nhận. ADMIN được xóa mọi bản ghi.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({ type: QueryVaccinationDetailsDto })
  @ApiNoContentResponse({ description: 'Xóa bản ghi tiêm chủng thành công.' })
  @ApiBadRequestResponse({
    description:
      'Mã hoặc tham số không hợp lệ, hoặc thiếu scope khi có nhiều vai trò.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Không có quyền sử dụng scope hoặc xóa bản ghi.',
  })
  @ApiNotFoundResponse({
    description:
      'Bản ghi không tồn tại, đã bị xóa hoặc nằm ngoài phạm vi được xem.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  remove(
    @Req() request: RequestWithUser,
    @Param('id', ParseVaccinationIdPipe) id: string,
    @Query(vaccinationPipe(QueryVaccinationDetailsDto))
    query: Readonly<QueryVaccinationDetailsDto>,
  ): Promise<void> {
    return this.vaccinations.remove(request.user, id, query.scope);
  }
}

@ApiTags('Vaccinations')
@ApiBearerAuth()
@Controller('pets')
export class PetVaccinationsController {
  constructor(private readonly vaccinations: VaccinationsService) {}

  @Post(':petId/vaccinations')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Ghi nhận mũi tiêm cho thú cưng',
    description:
      'Tài khoản nhiều vai trò phải chọn scope. CUSTOMER tự khai cho thú cưng của mình. CLINIC_ADMIN phải liên kết bệnh án tại phòng khám mình quản lý. ADMIN có thể liên kết bệnh án. Khi có bệnh án, hệ thống tự lấy tên phòng khám.',
  })
  @ApiParam({ name: 'petId', type: String, format: 'uuid' })
  @ApiQuery({ type: QueryVaccinationDetailsDto })
  @ApiBody({
    type: CreateVaccinationDto,
    examples: {
      mine: {
        value: {
          vaccine_name: 'Rabies',
          administered_at: '2026-10-15',
          administering_clinic_name: 'Happy Pet',
        },
      },
      clinic: {
        value: {
          vaccine_name: 'Rabies',
          administered_at: '2026-10-15',
          medical_record_id: 'a5d92b89-0d2b-4da2-a49a-f0123e4d5678',
        },
      },
      all: { value: { vaccine_name: 'DHPP', administered_at: '2026-05-18' } },
    },
  })
  @ApiCreatedResponse({ type: VaccinationWriteResponseDto })
  @ApiBadRequestResponse({
    description: 'Dữ liệu, phạm vi hoặc liên kết bệnh án không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Không có quyền sử dụng scope hoặc phòng khám đã ngừng hoạt động.',
  })
  @ApiNotFoundResponse({
    description:
      'Không tìm thấy thú cưng hoặc bệnh án trong phạm vi được phép.',
  })
  @ApiConflictResponse({
    description: 'Thú cưng đã có mũi tiêm cùng loại vào ngày này.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  create(
    @Req() request: RequestWithUser,
    @Param('petId', ParsePetIdPipe) petId: string,
    @Query(vaccinationPipe(QueryVaccinationDetailsDto))
    query: Readonly<QueryVaccinationDetailsDto>,
    @Body(vaccinationPipe(CreateVaccinationDto))
    dto: Readonly<CreateVaccinationDto>,
  ): Promise<VaccinationWriteDto> {
    return this.vaccinations.create(request.user, petId, query.scope, dto);
  }

  @Get(':petId/vaccinations')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Xem lịch sử tiêm chủng của một thú cưng',
    description:
      'Mũi tiêm mới nhất hiển thị trước. Tài khoản nhiều vai trò phải chọn scope. Phòng khám chỉ xem các mũi do phòng khám mình quản lý ghi nhận. Nếu pet có lịch đã xác nhận hoặc hoàn thành nhưng chưa tiêm tại đó, danh sách sẽ rỗng.',
  })
  @ApiParam({ name: 'petId', type: String, format: 'uuid' })
  @ApiQuery({ type: QueryPetVaccinationHistoryDto })
  @ApiOkResponse({ type: PetVaccinationHistoryResponseDto })
  @ApiBadRequestResponse({
    description:
      'Mã thú cưng hoặc tham số không hợp lệ, hoặc thiếu scope khi có nhiều vai trò.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({ description: 'Không có quyền xem phạm vi đã chọn.' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy thú cưng trong phạm vi được phép.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  findHistoryByPet(
    @Req() request: RequestWithUser,
    @Param('petId', ParsePetIdPipe) petId: string,
    @Query(vaccinationPipe(QueryPetVaccinationHistoryDto))
    query: Readonly<QueryPetVaccinationHistoryDto>,
  ): Promise<PetVaccinationHistoryDto> {
    return this.vaccinations.findHistoryByPet(request.user, petId, query);
  }
}
