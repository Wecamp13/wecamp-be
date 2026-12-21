import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import { ClinicListMetaDto } from './clinic-list-item.dto.js';

export class ClinicAdminListItemDto {
  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty({ format: 'uuid' })
  clinic_id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  joined_at!: string;

  @ApiProperty({ example: 'admin@clinic.example' })
  email!: string;

  @ApiProperty({ example: 'Nguyen Van A' })
  full_name!: string;

  @ApiProperty({ type: String, nullable: true, example: '0901234567' })
  phone!: string | null;

  @ApiProperty({ type: String, format: 'uri', nullable: true })
  avatar_url!: string | null;
}

export class ClinicAdminListDataDto {
  @ApiProperty({ type: ClinicAdminListItemDto, isArray: true })
  items!: ClinicAdminListItemDto[];

  @ApiProperty({ type: ClinicListMetaDto })
  meta!: ClinicListMetaDto;
}

export class ClinicAdminListResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: ClinicAdminListDataDto })
  data!: ClinicAdminListDataDto;
}
