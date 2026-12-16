import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';

export class ClinicListItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Sunrise Pet Clinic' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true })
  address!: string | null;

  @ApiProperty({ type: String, nullable: true })
  city!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 10.75 })
  latitude!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 106.7 })
  longitude!: number | null;

  @ApiProperty({ type: String, format: 'uri', nullable: true })
  logo_url!: string | null;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: string;
}

export class ClinicListMetaDto {
  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 1 })
  total_pages!: number;
}

export class ClinicListDataDto {
  @ApiProperty({ type: ClinicListItemDto, isArray: true })
  items!: ClinicListItemDto[];

  @ApiProperty({ type: ClinicListMetaDto })
  meta!: ClinicListMetaDto;
}

export class ClinicListResponseDto extends OmitType(ApiResponseDto, ['data']) {
  @ApiProperty({ type: ClinicListDataDto })
  data!: ClinicListDataDto;
}

export class ClinicDetailsResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: ClinicListItemDto })
  data!: ClinicListItemDto;
}
