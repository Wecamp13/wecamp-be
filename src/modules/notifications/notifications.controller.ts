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
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import {
  type NotificationListDto,
  NotificationListResponseDto,
} from './dto/notification-response.dto.js';
import { QueryNotificationDto } from './dto/query-notification.dto.js';
import { NotificationsService } from './notifications.service.js';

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
}
