import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export class AssignClinicAdminDto {
  @IsUUID('4', {
    message: i18nValidationMessage('errors.clinics.invalid_user_id'),
  })
  @ApiProperty({
    format: 'uuid',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  user_id!: string;
}
