import {
  Controller,
  Get,
  Query,
  Req,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { QueryVaccinationDto } from './dto/query-vaccination.dto.js';
import {
  VaccinationListResponseDto,
  type VaccinationListDto,
} from './dto/vaccination-list-item.dto.js';
import { VaccinationsService } from './vaccinations.service.js';

const listQueryPipe = new ValidationPipe({
  expectedType: QueryVaccinationDto,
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
    @Query(listQueryPipe) query: Readonly<QueryVaccinationDto>,
  ): Promise<VaccinationListDto> {
    return this.vaccinations.findAll(request.user, query);
  }
}
