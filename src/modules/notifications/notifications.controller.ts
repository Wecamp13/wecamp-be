import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  I18nValidationExceptionFilter,
  i18nValidationErrorFactory,
} from 'nestjs-i18n';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import {
  type MarkAllReadDto,
  MarkAllReadResponseDto,
  type NotificationDto,
  type NotificationListDto,
  NotificationListResponseDto,
  NotificationResponseDto,
} from './dto/notification-response.dto.js';
import { QueryNotificationDto } from './dto/query-notification.dto.js';
import { NotificationsService } from './notifications.service.js';
import { ParseNotificationIdPipe } from './parse-notification-id.pipe.js';

const listQueryPipe = new ValidationPipe({
  expectedType: QueryNotificationDto,
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  // One message per parameter: page=abc would otherwise fail IsInt, Min and Max at once.
  stopAtFirstError: true,
  exceptionFactory: (errors) => {
    for (const error of errors) {
      if (error.constraints?.whitelistValidation) {
        error.constraints.whitelistValidation =
          'validation.notifications.unexpected_query';
      }
    }
    return i18nValidationErrorFactory(errors);
  },
});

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
}
