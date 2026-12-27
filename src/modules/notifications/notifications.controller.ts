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
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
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
  type DeleteAllNotificationsDto,
  DeleteAllNotificationsResponseDto,
  DeleteNotificationResponseDto,
  type MarkAllReadDto,
  MarkAllReadResponseDto,
  type NotificationDto,
  type NotificationListDto,
  NotificationListResponseDto,
  NotificationResponseDto,
  SendNotificationResponseDto,
  type SendNotificationResultDto,
} from './dto/notification-response.dto.js';
import {
  DeleteAllNotificationsQueryDto,
  QueryNotificationDto,
} from './dto/query-notification.dto.js';
import {
  BroadcastNotificationDto,
  SendNotificationDto,
} from './dto/send-notification.dto.js';
import { NotificationsService } from './notifications.service.js';
import { ParseNotificationIdPipe } from './parse-notification-id.pipe.js';

// Validates one DTO with localized messages; a field or query parameter the
// DTO does not declare is refused with the given message key.
function localizedPipe(expectedType: new () => object, unexpectedKey: string) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    // One message per field: page=abc would otherwise fail IsInt, Min and Max at once.
    stopAtFirstError: true,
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

const listQueryPipe = localizedPipe(
  QueryNotificationDto,
  'validation.notifications.unexpected_query',
);

// A filter such as user_id must be refused: ignoring it would delete the
// notifications of every user.
const deleteAllQueryPipe = localizedPipe(
  DeleteAllNotificationsQueryDto,
  'validation.notifications.unexpected_query',
);

const sendBodyPipe = localizedPipe(
  SendNotificationDto,
  'validation.notifications.unexpected_field',
);

const broadcastBodyPipe = localizedPipe(
  BroadcastNotificationDto,
  'validation.notifications.unexpected_field',
);

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  // No @Roles: every signed-in account may list its own notifications.
  @Get()
  @ApiOperation({
    summary: 'Xem danh sách thông báo',
    description:
      'Mới nhất trước. ADMIN xem mọi thông báo kèm người nhận; CLINIC_ADMIN và CUSTOMER chỉ xem thông báo của mình. Số chưa đọc trên chuông: gửi is_read=false và đọc meta.total; ADMIN gửi thêm user_id của chính mình.',
  })
  @ApiQuery({ type: QueryNotificationDto })
  @ApiOkResponse({ type: NotificationListResponseDto })
  @ApiBadRequestResponse({ description: 'Tham số truy vấn không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  findAll(
    @Req() request: RequestWithUser,
    @Query(listQueryPipe) query: Readonly<QueryNotificationDto>,
  ): Promise<NotificationListDto> {
    return this.notifications.findAll(request.user, query);
  }

  @Post()
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'ADMIN gửi thông báo cho người dùng được chọn',
    description:
      'Tạo một thông báo SYSTEM_ANNOUNCEMENT chưa đọc cho mỗi người nhận. Chỉ cần một người nhận không tồn tại hoặc ngừng hoạt động thì không thông báo nào được tạo.',
  })
  @ApiBody({ type: SendNotificationDto })
  @ApiCreatedResponse({ type: SendNotificationResponseDto })
  @ApiBadRequestResponse({
    description: 'Dữ liệu không hợp lệ hoặc có trường thừa.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được gửi thông báo.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'INVALID_RECIPIENT: có người nhận không tồn tại hoặc ngừng hoạt động.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  send(
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(sendBodyPipe) dto: Readonly<SendNotificationDto>,
  ): Promise<SendNotificationResultDto> {
    return this.notifications.send(dto);
  }

  @Post('broadcast')
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'ADMIN gửi thông báo cho mọi người dùng đang hoạt động',
    description:
      'Tạo một thông báo SYSTEM_ANNOUNCEMENT chưa đọc cho mỗi tài khoản đang hoạt động và chưa bị xóa, kể cả người gửi. Người có nhiều vai trò chỉ nhận một thông báo. Mỗi lần gọi tạo một đợt thông báo mới.',
  })
  @ApiBody({ type: BroadcastNotificationDto })
  @ApiCreatedResponse({ type: SendNotificationResponseDto })
  @ApiBadRequestResponse({
    description: 'Dữ liệu không hợp lệ hoặc có trường thừa.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được gửi thông báo.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  broadcast(
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(broadcastBodyPipe) dto: Readonly<BroadcastNotificationDto>,
  ): Promise<SendNotificationResultDto> {
    return this.notifications.broadcast(dto);
  }

  // No @Roles: every signed-in account may open its own notifications.
  @Get(':id')
  @ApiOperation({
    summary: 'Xem chi tiết một thông báo',
    description:
      'ADMIN xem được mọi thông báo kèm người nhận; CLINIC_ADMIN và CUSTOMER chỉ xem thông báo của mình. Xem chi tiết không đổi is_read; dùng PATCH /notifications/{id}/read để đánh dấu đã đọc.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ type: NotificationResponseDto })
  @ApiBadRequestResponse({ description: 'ID thông báo không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiNotFoundResponse({
    description:
      'Thông báo không tồn tại, hoặc không phải của bạn khi bạn không phải ADMIN.',
  })
  findOne(
    @Req() request: RequestWithUser,
    @Param('id', ParseNotificationIdPipe) id: string,
  ): Promise<NotificationDto> {
    return this.notifications.findOne(request.user, id);
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Đánh dấu đã đọc tất cả thông báo của mình',
    description:
      'Chỉ đổi thông báo của người đang đăng nhập, kể cả khi là ADMIN. Gọi lại khi không còn thông báo chưa đọc trả về updated_count = 0.',
  })
  @ApiOkResponse({ type: MarkAllReadResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  markAllRead(@Req() request: RequestWithUser): Promise<MarkAllReadDto> {
    return this.notifications.markAllRead(request.user.sub);
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'Đánh dấu một thông báo đã đọc',
    description:
      'Chỉ người nhận được đánh dấu, kể cả khi người gọi là ADMIN. Gọi lại vẫn thành công và giữ read_at của lần đầu. Kết quả không có recipient.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ type: NotificationResponseDto })
  @ApiBadRequestResponse({ description: 'ID thông báo không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiNotFoundResponse({
    description: 'Thông báo không tồn tại hoặc không phải của bạn.',
  })
  markRead(
    @Req() request: RequestWithUser,
    @Param('id', ParseNotificationIdPipe) id: string,
  ): Promise<NotificationDto> {
    return this.notifications.markRead(request.user.sub, id);
  }

  @Delete()
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'ADMIN xóa tất cả thông báo trong hệ thống',
    description:
      'Xóa vĩnh viễn thông báo của mọi người dùng, không chỉ của người gọi, và không khôi phục được. Không nhận bộ lọc: có bất kỳ tham số truy vấn nào thì bị từ chối và không thông báo nào bị xóa. Gọi lại khi không còn thông báo nào trả về deleted_count = 0.',
  })
  @ApiOkResponse({ type: DeleteAllNotificationsResponseDto })
  @ApiBadRequestResponse({ description: 'Có tham số truy vấn thừa.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được xóa thông báo.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  removeAll(
    // Never read; it is declared so that the pipe refuses every query parameter.
    @Query(deleteAllQueryPipe) _query: Readonly<DeleteAllNotificationsQueryDto>,
  ): Promise<DeleteAllNotificationsDto> {
    return this.notifications.removeAll();
  }

  @Delete(':id')
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'ADMIN xóa một thông báo',
    description:
      'Xóa vĩnh viễn đúng một thông báo, kể cả khi người nhận là người khác, và không khôi phục được. ADMIN lấy id từ GET /notifications.',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ type: DeleteNotificationResponseDto })
  @ApiBadRequestResponse({ description: 'ID thông báo không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò ADMIN được xóa thông báo.',
  })
  @ApiNotFoundResponse({
    description: 'Thông báo không tồn tại hoặc đã bị xóa.',
  })
  remove(@Param('id', ParseNotificationIdPipe) id: string): Promise<null> {
    return this.notifications.remove(id);
  }
}
