import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  Req,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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

function queryPipe(expectedType: new () => object) {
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
            'validation.vaccinations.unexpected_query';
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
    @Query(queryPipe(QueryVaccinationDto)) query: Readonly<QueryVaccinationDto>,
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
    @Query(queryPipe(QueryVaccinationDetailsDto))
    query: Readonly<QueryVaccinationDetailsDto>,
  ): Promise<VaccinationDetailsDto> {
    return this.vaccinations.findOne(request.user, id, query.scope);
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
    @Query(queryPipe(QueryVaccinationDetailsDto))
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
    @Query(queryPipe(QueryPetVaccinationHistoryDto))
    query: Readonly<QueryPetVaccinationHistoryDto>,
  ): Promise<PetVaccinationHistoryDto> {
    return this.vaccinations.findHistoryByPet(request.user, petId, query);
  }
}
