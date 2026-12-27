import { Body, Controller, Param, Post, Req, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { I18nValidationExceptionFilter } from 'nestjs-i18n';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { ParseClinicIdPipe } from '../clinics/parse-clinic-id.pipe.js';
import {
  SendNotificationResponseDto,
  type SendNotificationResultDto,
} from './dto/notification-response.dto.js';
import { SendClinicNotificationDto } from './dto/send-notification.dto.js';
import { localizedPipe } from './localized-validation.pipe.js';
import { NotificationsService } from './notifications.service.js';

const sendBodyPipe = localizedPipe(
  SendClinicNotificationDto,
  'validation.notifications.unexpected_field',
);

// Lives here rather than in ClinicsModule, so that no module has to import another.
@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('clinics')
export class ClinicNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post(':clinicId/notifications')
  @Roles(RoleEnum.CLINIC_ADMIN)
  @ApiOperation({
    summary: 'CLINIC_ADMIN gửi thông báo cho khách hàng của phòng khám',
    description:
      'Người gọi phải được phân công quản lý phòng khám. Tạo một thông báo CLINIC_ANNOUNCEMENT chưa đọc cho mỗi người nhận, kèm clinic_id và clinic_name trong data. ' +
      'Khách hàng của phòng khám là tài khoản đang hoạt động, chưa bị xóa và đã đặt ít nhất một lịch hẹn tại đó, ở bất kỳ trạng thái nào; khách có nhiều lịch hẹn chỉ nhận một thông báo. ' +
      'Không gửi recipient_ids thì gửi cho mọi khách hàng; phòng khám chưa có khách hàng nào trả về created_count = 0. ' +
      'Chỉ cần một người trong recipient_ids không phải khách hàng của phòng khám thì không thông báo nào được tạo. Mỗi lần gọi tạo một đợt thông báo mới.',
  })
  @ApiParam({ name: 'clinicId', type: String, format: 'uuid' })
  @ApiBody({ type: SendClinicNotificationDto })
  @ApiCreatedResponse({ type: SendNotificationResponseDto })
  @ApiBadRequestResponse({
    description:
      'ID phòng khám hoặc dữ liệu không hợp lệ, recipient_ids rỗng, hoặc có trường thừa.',
  })
  @ApiUnauthorizedResponse({
    description: 'Chưa đăng nhập hoặc phiên không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò CLINIC_ADMIN được gửi thông báo của phòng khám.',
  })
  @ApiNotFoundResponse({
    description:
      'Phòng khám không tồn tại, đã bị xóa, hoặc bạn không được phân công quản lý.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'INVALID_RECIPIENT: có người nhận không phải khách hàng đang hoạt động của phòng khám. CLINIC_INACTIVE: phòng khám đã ngừng hoạt động.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  send(
    @Req() request: RequestWithUser,
    @Param('clinicId', ParseClinicIdPipe) clinicId: string,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(sendBodyPipe) dto: Readonly<SendClinicNotificationDto>,
  ): Promise<SendNotificationResultDto> {
    return this.notifications.sendToClinicCustomers(
      request.user.sub,
      clinicId,
      dto,
    );
  }
}
