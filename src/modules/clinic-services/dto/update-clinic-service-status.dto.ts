import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsDefined } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export class UpdateClinicServiceStatusDto {
  @IsDefined({
    message: i18nValidationMessage('errors.clinics.invalid_service_is_active'),
  })
  @IsBoolean({
    message: i18nValidationMessage('errors.clinics.invalid_service_is_active'),
  })
  @ApiProperty({ example: false })
  is_active!: boolean;
}
