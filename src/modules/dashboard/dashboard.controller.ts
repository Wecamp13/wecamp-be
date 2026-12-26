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
import { DashboardService } from './dashboard.service.js';
import {
  AppointmentStatisticsQueryDto,
  DashboardOverviewQueryDto,
} from './dto/dashboard-query.dto.js';
import {
  AppointmentStatisticsResponseDto,
  DashboardOverviewResponseDto,
} from './dto/dashboard-response.dto.js';

function localizedQueryPipe(expectedType: new () => object) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    stopAtFirstError: true,
    exceptionFactory: (errors) => {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation) {
          error.constraints.whitelistValidation =
            'validation.dashboard.unexpected_query';
        }
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}

const overviewPipe = localizedQueryPipe(DashboardOverviewQueryDto);
const statisticsPipe = localizedQueryPipe(AppointmentStatisticsQueryDto);

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('overview')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Xem các thẻ tổng quan lịch hẹn trong phạm vi được phép.',
    description:
      'Phạm vi ADMIN là toàn hệ thống, CLINIC_ADMIN là các clinic được giao và CUSTOMER là lịch hẹn do chính người dùng yêu cầu.',
  })
  @ApiQuery({ type: DashboardOverviewQueryDto })
  @ApiOkResponse({ type: DashboardOverviewResponseDto })
  @ApiBadRequestResponse({ description: 'Tham số truy vấn không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Tài khoản không có quyền xem Dashboard.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  overview(
    @Req() request: RequestWithUser,
    @Query(overviewPipe) query: Readonly<DashboardOverviewQueryDto>,
  ): Promise<DashboardOverviewResponseDto> {
    return this.dashboard.overview(request.user, query.period);
  }

  @Get('appointments')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Thống kê lịch hẹn theo ngày hẹn và trạng thái hiện tại.',
    description:
      'Dữ liệu chỉ gồm lịch hẹn trong khoảng đã chọn. Phạm vi quyền được áp dụng từ tài khoản đăng nhập trước mọi điều kiện lọc.',
  })
  @ApiQuery({ type: AppointmentStatisticsQueryDto })
  @ApiOkResponse({ type: AppointmentStatisticsResponseDto })
  @ApiBadRequestResponse({ description: 'Tham số truy vấn không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Tài khoản không có quyền xem Dashboard.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  appointmentStatistics(
    @Req() request: RequestWithUser,
    @Query(statisticsPipe) query: Readonly<AppointmentStatisticsQueryDto>,
  ): Promise<AppointmentStatisticsResponseDto> {
    return this.dashboard.appointmentStatistics(request.user, query);
  }
}
