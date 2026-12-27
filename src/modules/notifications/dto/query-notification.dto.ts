import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { NotificationTypeEnum } from '../enums/notification-type.enum.js';

const SORT_FIELDS = ['created_at'] as const;
const SORT_ORDERS = ['ASC', 'DESC'] as const;

// {values} is filled from the code, so the i18n files never list stale values.
const msg = (key: string, values?: readonly string[]) => ({
  message: i18nValidationMessage(
    `validation.notifications.${key}`,
    values && { values: values.join(', ') },
  ),
});

// Every base-class rule is declared again so each message has an i18n key;
// class-validator lets a subclass rule replace the inherited one of the same name.
export class QueryNotificationDto extends BaseListDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsInt(msg('page'))
  @Min(1, msg('page'))
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 100), msg('page'))
  override page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsInt(msg('limit'))
  @Min(1, msg('limit'))
  @Max(100, msg('limit'))
  override limit = 10;

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: 'created_at' })
  @IsString(msg('sort_by', SORT_FIELDS))
  @IsIn(SORT_FIELDS, msg('sort_by', SORT_FIELDS))
  override sort_by: (typeof SORT_FIELDS)[number] = 'created_at';

  @ApiPropertyOptional({ enum: SORT_ORDERS, default: 'DESC' })
  @IsString(msg('sort_order', SORT_ORDERS))
  @IsIn(SORT_ORDERS, msg('sort_order', SORT_ORDERS))
  override sort_order: (typeof SORT_ORDERS)[number] = 'DESC';

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'false chỉ lấy thông báo chưa đọc; meta.total khi đó là số hiển thị trên chuông.',
  })
  // Only the two exact strings: Boolean('false') would be true.
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsOptional()
  @IsBoolean(msg('is_read'))
  is_read?: boolean;

  @ApiPropertyOptional({ enum: NotificationTypeEnum })
  @IsOptional()
  @IsEnum(
    NotificationTypeEnum,
    msg('type', Object.values(NotificationTypeEnum)),
  )
  type?: NotificationTypeEnum;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Lọc theo người nhận, dành cho ADMIN. Vai trò khác gửi id của người khác sẽ nhận danh sách rỗng.',
  })
  @IsOptional()
  @IsUUID('all', msg('user_id'))
  user_id?: string;
}

// Declares no parameter: for an endpoint that must refuse every one of them,
// because ignoring a filter would reach more people than the caller meant.
export class NoQueryDto {}
