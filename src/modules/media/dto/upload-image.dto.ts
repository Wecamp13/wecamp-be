import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from 'nestjs-i18n';
import { IsEnum } from 'class-validator';

import { MediaPurpose } from '../enums/media-purpose.enum.js';

export class UploadImageDto {
  @IsEnum(MediaPurpose, {
    message: i18nValidationMessage('validation.media.purpose'),
  })
  @ApiProperty({
    enum: MediaPurpose,
    example: MediaPurpose.AVATAR,
    description: [
      'Allowed roles by purpose:',
      '- AVATAR: ADMIN, CLINIC_ADMIN, CUSTOMER.',
      '- AVATAR_PET: ADMIN, CUSTOMER.',
      '- CLINIC_IMAGE: ADMIN, CLINIC_ADMIN.',
    ].join('\n'),
  })
  purpose!: MediaPurpose;
}
