import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { CreateVaccinationDto } from './create-vaccination.dto.js';

const clinicName = {
  message: i18nValidationMessage('validation.vaccinations.clinic_name'),
};

export class UpdateVaccinationDto extends PartialType(
  OmitType(CreateVaccinationDto, [
    'medical_record_id',
    'administering_clinic_name',
  ]),
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 255,
    description:
      'Chỉ sửa tên nơi tiêm tự nhập khi không có liên kết phòng khám hoặc bệnh án.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString(clinicName)
  @MaxLength(255, clinicName)
  administering_clinic_name?: string | null;
}
