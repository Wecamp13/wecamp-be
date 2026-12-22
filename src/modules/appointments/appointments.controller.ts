import {
  Body,
  Controller,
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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  I18nValidationExceptionFilter,
  i18nValidationErrorFactory,
} from 'nestjs-i18n';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import {
  CANCELLER_ROLES,
  COMPLETER_ROLES,
  REVIEWER_ROLES,
} from './appointment-transitions.js';
import { AppointmentsAccessExceptionFilter } from './appointments-access-exception.filter.js';
import { AppointmentsService } from './appointments.service.js';
import {
  type AppointmentDto,
  type AppointmentListDto,
  AppointmentListResponseDto,
  AppointmentResponseDto,
  type AppointmentStatusHistoryDto,
  AppointmentStatusHistoryResponseDto,
  CreatedAppointmentResponseDto,
} from './dto/appointment-response.dto.js';
import {
  APPOINTMENT_DATE_EXAMPLE,
  CreateAppointmentDto,
} from './dto/create-appointment.dto.js';
import { CancelAppointmentDto } from './dto/cancel-appointment.dto.js';
import { QueryAppointmentDto } from './dto/query-appointment.dto.js';
import { RejectAppointmentDto } from './dto/reject-appointment.dto.js';
import { UpdateAppointmentDto } from './dto/update-appointment.dto.js';
import { ParseAppointmentIdPipe } from './parse-appointment-id.pipe.js';

// Validates one DTO with localized messages; a field or query parameter the
// DTO does not declare is refused with the given message key.
function localizedPipe(
  expectedType: new () => object,
  unexpectedKey: string,
  options: { stopAtFirstError?: boolean } = {},
) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    ...options,
    exceptionFactory: (errors) => {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation) {
          error.constraints.whitelistValidation = unexpectedKey;
        }
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}

const createBodyPipe = localizedPipe(
  CreateAppointmentDto,
  'validation.appointments.unexpected_field',
);

const updateBodyPipe = localizedPipe(
  UpdateAppointmentDto,
  'validation.appointments.unexpected_field',
);

// One message per parameter: page=abc would otherwise fail IsInt, Min and Max at once.
const listQueryPipe = localizedPipe(
  QueryAppointmentDto,
  'validation.appointments.unexpected_query',
  { stopAtFirstError: true },
);

// One message for the reason: a missing one would otherwise fail IsString and Length.
const rejectBodyPipe = localizedPipe(
  RejectAppointmentDto,
  'validation.appointments.unexpected_field',
  { stopAtFirstError: true },
);

// One message for the reason: a number would otherwise fail IsString and MaxLength.
const cancelBodyPipe = localizedPipe(
  CancelAppointmentDto,
  'validation.appointments.unexpected_field',
  { stopAtFirstError: true },
);

@ApiTags('Appointments')
@ApiBearerAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Post()
  @Roles(RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Khách hàng gửi yêu cầu đặt lịch khám cho thú cưng của mình',
    description:
      'Lịch hẹn được tạo ở trạng thái PENDING. Tên, giá và thời lượng của dịch vụ được chụp lại tại thời điểm đặt. Người đặt lấy từ tài khoản đang đăng nhập. Một thú cưng không thể có hai lịch PENDING hoặc CONFIRMED ở cùng phòng khám trong cùng một ngày.',
  })
  @ApiBody({
    type: CreateAppointmentDto,
    examples: {
      standard: {
        summary: 'Đặt lịch khám',
        value: {
          pet_id: 'ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf',
          clinic_id: 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10',
          clinic_service_id: '9b1f3c2e-5a6d-4e7f-8a9b-0c1d2e3f4a5b',
          appointment_date: APPOINTMENT_DATE_EXAMPLE,
          symptoms: 'Gãi tai liên tục.',
          notes: 'Muốn khám buổi sáng.',
        },
      },
    },
  })
  @ApiCreatedResponse({
    type: CreatedAppointmentResponseDto,
    description: 'Tạo yêu cầu đặt lịch thành công.',
  })
  @ApiBadRequestResponse({
    description: 'Dữ liệu không hợp lệ, có trường thừa hoặc ngày hẹn đã qua.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò CUSTOMER được đặt lịch.',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy thú cưng của bạn hoặc phòng khám.',
  })
  @ApiConflictResponse({
    description:
      'APPOINTMENT_DUPLICATE: thú cưng đã có lịch PENDING hoặc CONFIRMED ở phòng khám này trong ngày đã chọn.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'CLINIC_INACTIVE, SERVICE_NOT_IN_CLINIC hoặc SERVICE_INACTIVE: phòng khám ngừng hoạt động, dịch vụ không thuộc phòng khám hoặc đã ngừng cung cấp.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter(
      'errors.appointments.create_forbidden',
    ),
    new I18nValidationExceptionFilter({ detailedErrors: false }),
  )
  create(
    @Req() request: RequestWithUser,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(createBodyPipe) dto: Readonly<CreateAppointmentDto>,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.create(request.user.sub, dto);
  }

  @Get()
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiQuery({ type: QueryAppointmentDto })
  @ApiOperation({
    summary: 'Xem danh sách lịch hẹn có phân trang và bộ lọc',
    description:
      'CUSTOMER chỉ thấy lịch hẹn do mình đặt, CLINIC_ADMIN chỉ thấy lịch hẹn của phòng khám được gán cho mình, ADMIN thấy tất cả. Phạm vi này được áp trước mọi bộ lọc, nên lọc theo clinic_id hoặc pet_id ngoài phạm vi trả về danh sách rỗng thay vì báo lỗi.',
  })
  @ApiOkResponse({
    type: AppointmentListResponseDto,
    description:
      'Danh sách lịch hẹn trong phạm vi được xem và thông tin phân trang.',
  })
  @ApiBadRequestResponse({
    description:
      'Tham số truy vấn không hợp lệ, có tham số thừa hoặc from_date sau to_date.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Tài khoản không có vai trò được xem lịch hẹn.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter('errors.appointments.list_forbidden'),
    new I18nValidationExceptionFilter({ detailedErrors: false }),
  )
  findAll(
    @Req() request: RequestWithUser,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Query(listQueryPipe) query: Readonly<QueryAppointmentDto>,
  ): Promise<AppointmentListDto> {
    return this.appointmentsService.findAll(request.user, query);
  }

  @Get(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary: 'Xem chi tiết một lịch hẹn',
    description:
      'CUSTOMER chỉ xem được lịch hẹn do mình đặt, CLINIC_ADMIN chỉ xem được lịch hẹn của phòng khám được gán cho mình, ADMIN xem được tất cả. Lịch hẹn ngoài phạm vi trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiOkResponse({
    type: AppointmentResponseDto,
    description: 'Chi tiết lịch hẹn.',
  })
  @ApiBadRequestResponse({ description: 'ID lịch hẹn không phải UUID.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Tài khoản không có vai trò được xem lịch hẹn.',
  })
  @ApiNotFoundResponse({
    description: 'Lịch hẹn không tồn tại hoặc nằm ngoài phạm vi được xem.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter('errors.appointments.view_forbidden'),
  )
  findOne(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.findOne(id, request.user);
  }

  @Get(':id/status-history')
  @Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary: 'Xem lịch sử thay đổi trạng thái của một lịch hẹn',
    description:
      'Trả về các lần đổi trạng thái theo thứ tự thời gian, cũ nhất trước; dòng đầu tiên là lúc tạo (null -> PENDING). Chỉ đọc: lịch sử được ghi tự động mỗi khi trạng thái thay đổi. Phạm vi giống xem chi tiết: CUSTOMER chỉ xem được lịch hẹn do mình đặt, CLINIC_ADMIN chỉ xem được lịch hẹn của phòng khám được gán cho mình, ADMIN xem được tất cả. Lịch hẹn ngoài phạm vi trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiOkResponse({
    type: AppointmentStatusHistoryResponseDto,
    description: 'Lịch sử trạng thái, sắp xếp từ cũ đến mới.',
  })
  @ApiBadRequestResponse({ description: 'ID lịch hẹn không phải UUID.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Tài khoản không có vai trò được xem lịch hẹn.',
  })
  @ApiNotFoundResponse({
    description: 'Lịch hẹn không tồn tại hoặc nằm ngoài phạm vi được xem.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter('errors.appointments.view_forbidden'),
  )
  findStatusHistory(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
  ): Promise<AppointmentStatusHistoryDto[]> {
    return this.appointmentsService.findStatusHistory(id, request.user);
  }

  @Patch(':id')
  @Roles(RoleEnum.CUSTOMER)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary: 'Khách hàng sửa yêu cầu đặt lịch của mình khi còn PENDING',
    description:
      'Chỉ người đặt sửa được, và chỉ khi lịch hẹn còn PENDING. Gửi các trường cần đổi: pet_id, clinic_service_id, appointment_date, symptoms, notes; trường không gửi giữ nguyên. Không đổi được phòng khám: muốn đặt phòng khám khác thì hủy rồi tạo yêu cầu mới. Đổi dịch vụ thì tên, giá và thời lượng được chụp lại. Trạng thái không đổi nên không ghi lịch sử trạng thái. Lịch hẹn không do bạn đặt trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiBody({
    type: UpdateAppointmentDto,
    examples: {
      changeDate: {
        summary: 'Đổi ngày hẹn',
        value: { appointment_date: APPOINTMENT_DATE_EXAMPLE },
      },
      changeService: {
        summary: 'Đổi dịch vụ và ghi chú',
        value: {
          clinic_service_id: '9b1f3c2e-5a6d-4e7f-8a9b-0c1d2e3f4a5b',
          notes: 'Muốn khám buổi chiều.',
        },
      },
    },
  })
  @ApiOkResponse({
    type: AppointmentResponseDto,
    description: 'Cập nhật thành công, trả về lịch hẹn đã cập nhật.',
  })
  @ApiBadRequestResponse({
    description:
      'ID lịch hẹn không phải UUID, dữ liệu không hợp lệ, ngày hẹn đã qua, hoặc có trường không được sửa (clinic_id, status, requested_by...).',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò CUSTOMER được sửa yêu cầu đặt lịch.',
  })
  @ApiNotFoundResponse({
    description:
      'Lịch hẹn không tồn tại hoặc không do bạn đặt, hoặc không tìm thấy thú cưng của bạn.',
  })
  @ApiConflictResponse({
    description:
      'APPOINTMENT_NOT_PENDING: lịch hẹn không còn PENDING (đã được duyệt, từ chối, hủy hoặc hoàn thành). APPOINTMENT_DUPLICATE: thú cưng đã có lịch PENDING hoặc CONFIRMED khác ở phòng khám này trong ngày đã chọn.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'SERVICE_NOT_IN_CLINIC hoặc SERVICE_INACTIVE: dịch vụ không thuộc phòng khám của lịch hẹn hoặc đã ngừng cung cấp. CLINIC_INACTIVE: phòng khám của lịch hẹn đã ngừng hoạt động hoặc đã bị xóa.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter(
      'errors.appointments.update_forbidden',
    ),
    new I18nValidationExceptionFilter({ detailedErrors: false }),
  )
  update(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(updateBodyPipe) dto: Readonly<UpdateAppointmentDto>,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.update(id, request.user, dto);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(...REVIEWER_ROLES)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary: 'Duyệt yêu cầu đặt lịch đang chờ (PENDING -> CONFIRMED)',
    description:
      'Không có request body. CLINIC_ADMIN chỉ duyệt được lịch hẹn của phòng khám được gán cho mình, ADMIN duyệt được tất cả. Người duyệt và thời điểm duyệt được ghi vào reviewed_by và reviewed_at, kèm một dòng lịch sử trạng thái. Lịch hẹn ngoài phạm vi trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiOkResponse({
    type: AppointmentResponseDto,
    description: 'Duyệt thành công, trả về lịch hẹn đã cập nhật.',
  })
  @ApiBadRequestResponse({ description: 'ID lịch hẹn không phải UUID.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ ADMIN hoặc CLINIC_ADMIN được duyệt lịch hẹn.',
  })
  @ApiNotFoundResponse({
    description:
      'Lịch hẹn không tồn tại hoặc nằm ngoài phạm vi phòng khám của bạn.',
  })
  @ApiConflictResponse({
    description:
      'APPOINTMENT_INVALID_TRANSITION: lịch hẹn không còn ở trạng thái PENDING (đã được duyệt, từ chối, hủy hoặc hoàn thành).',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'APPOINTMENT_SELF_APPROVAL: người duyệt chính là người đặt lịch. APPOINTMENT_DATE_PASSED: ngày hẹn đã qua. CLINIC_INACTIVE: phòng khám của lịch hẹn đã ngừng hoạt động hoặc đã bị xóa.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter(
      'errors.appointments.approve_forbidden',
    ),
  )
  approve(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.approve(id, request.user);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles(...REVIEWER_ROLES)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary:
      'Từ chối yêu cầu đặt lịch đang chờ, kèm lý do (PENDING -> REJECTED)',
    description:
      'Bắt buộc gửi lý do, từ 1 đến 500 ký tự sau khi bỏ khoảng trắng ở hai đầu. CLINIC_ADMIN chỉ từ chối được lịch hẹn của phòng khám được gán cho mình, ADMIN từ chối được tất cả. Người từ chối và thời điểm được ghi vào reviewed_by và reviewed_at; lý do được lưu vào rejection_reason và vào dòng lịch sử trạng thái. Lịch hẹn ngoài phạm vi trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiBody({
    type: RejectAppointmentDto,
    examples: {
      standard: {
        summary: 'Từ chối vì kín lịch',
        value: { reason: 'Phòng khám đã kín lịch vào ngày này.' },
      },
    },
  })
  @ApiOkResponse({
    type: AppointmentResponseDto,
    description: 'Từ chối thành công, trả về lịch hẹn đã cập nhật.',
  })
  @ApiBadRequestResponse({
    description:
      'ID lịch hẹn không phải UUID, thiếu lý do, lý do rỗng hoặc dài quá 500 ký tự, hoặc có trường thừa.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ ADMIN hoặc CLINIC_ADMIN được từ chối lịch hẹn.',
  })
  @ApiNotFoundResponse({
    description:
      'Lịch hẹn không tồn tại hoặc nằm ngoài phạm vi phòng khám của bạn.',
  })
  @ApiConflictResponse({
    description:
      'APPOINTMENT_INVALID_TRANSITION: lịch hẹn không còn ở trạng thái PENDING (đã được duyệt, từ chối, hủy hoặc hoàn thành).',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'CLINIC_INACTIVE: phòng khám của lịch hẹn đã ngừng hoạt động hoặc đã bị xóa.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter(
      'errors.appointments.reject_forbidden',
    ),
    new I18nValidationExceptionFilter({ detailedErrors: false }),
  )
  reject(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(rejectBodyPipe) dto: Readonly<RejectAppointmentDto>,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.reject(id, request.user, dto.reason);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(...CANCELLER_ROLES)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary: 'Hủy lịch hẹn (PENDING hoặc CONFIRMED -> CANCELLED)',
    description:
      'Lý do không bắt buộc, tối đa 500 ký tự sau khi bỏ khoảng trắng ở hai đầu. CUSTOMER hủy được lịch hẹn do chính mình đặt khi đang PENDING hoặc CONFIRMED. CLINIC_ADMIN chỉ hủy được lịch hẹn CONFIRMED của phòng khám được gán cho mình; lịch hẹn PENDING phải từ chối kèm lý do. ADMIN hủy được mọi lịch hẹn PENDING hoặc CONFIRMED. Lý do được lưu vào cancellation_reason và vào dòng lịch sử trạng thái. Lịch hẹn ngoài phạm vi trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiBody({
    type: CancelAppointmentDto,
    required: false,
    examples: {
      withReason: {
        summary: 'Hủy kèm lý do',
        value: { reason: 'Thú cưng đã khỏe, không cần khám nữa.' },
      },
      withoutReason: { summary: 'Hủy không kèm lý do', value: {} },
    },
  })
  @ApiOkResponse({
    type: AppointmentResponseDto,
    description: 'Hủy thành công, trả về lịch hẹn đã cập nhật.',
  })
  @ApiBadRequestResponse({
    description:
      'ID lịch hẹn không phải UUID, lý do không phải văn bản hoặc dài quá 500 ký tự, hoặc có trường thừa.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER, CLINIC_ADMIN hoặc ADMIN được hủy lịch hẹn.',
  })
  @ApiNotFoundResponse({
    description:
      'Lịch hẹn không tồn tại, không do bạn đặt, hoặc nằm ngoài phạm vi phòng khám của bạn.',
  })
  @ApiConflictResponse({
    description:
      'APPOINTMENT_INVALID_TRANSITION: lịch hẹn đã ở trạng thái cuối (từ chối, hủy hoặc hoàn thành), hoặc CLINIC_ADMIN hủy lịch hẹn còn PENDING.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter(
      'errors.appointments.cancel_forbidden',
    ),
    new I18nValidationExceptionFilter({ detailedErrors: false }),
  )
  cancel(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(cancelBodyPipe) dto: Readonly<CancelAppointmentDto>,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.cancel(id, request.user, dto.reason);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @Roles(...COMPLETER_ROLES)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOperation({
    summary: 'Đánh dấu lịch hẹn đã hoàn thành (CONFIRMED -> COMPLETED)',
    description:
      'Không có request body. CLINIC_ADMIN chỉ hoàn thành được lịch hẹn của phòng khám được gán cho mình, ADMIN hoàn thành được tất cả. Chỉ lịch hẹn CONFIRMED mới hoàn thành được; một dòng lịch sử trạng thái được ghi lại. Không tự tạo hồ sơ bệnh án. Lịch hẹn ngoài phạm vi trả về 404 giống như lịch hẹn không tồn tại.',
  })
  @ApiOkResponse({
    type: AppointmentResponseDto,
    description: 'Hoàn thành thành công, trả về lịch hẹn đã cập nhật.',
  })
  @ApiBadRequestResponse({ description: 'ID lịch hẹn không phải UUID.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ ADMIN hoặc CLINIC_ADMIN được hoàn thành lịch hẹn.',
  })
  @ApiNotFoundResponse({
    description:
      'Lịch hẹn không tồn tại hoặc nằm ngoài phạm vi phòng khám của bạn.',
  })
  @ApiConflictResponse({
    description:
      'APPOINTMENT_INVALID_TRANSITION: lịch hẹn không ở trạng thái CONFIRMED (còn chờ duyệt, hoặc đã từ chối, hủy hay hoàn thành).',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'CLINIC_INACTIVE: phòng khám của lịch hẹn đã ngừng hoạt động hoặc đã bị xóa.',
  })
  @UseFilters(
    new AppointmentsAccessExceptionFilter(
      'errors.appointments.complete_forbidden',
    ),
  )
  complete(
    @Req() request: RequestWithUser,
    @Param('id', ParseAppointmentIdPipe) id: string,
  ): Promise<AppointmentDto> {
    return this.appointmentsService.complete(id, request.user);
  }
}
