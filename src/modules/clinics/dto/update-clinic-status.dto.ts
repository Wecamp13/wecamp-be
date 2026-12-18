import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsDefined } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export class UpdateClinicStatusDto {
  @IsDefined({
    message: i18nValidationMessage('errors.clinics.invalid_is_active'),
  })
  @IsBoolean({
    message: i18nValidationMessage('errors.clinics.invalid_is_active'),
  })
  @ApiProperty({ example: false })
  is_active!: boolean;
}
