import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';

export class ClinicServiceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  clinic_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  symptoms!: string | null;

  @ApiProperty({ type: Number, example: 50 })
  price!: number;

  @ApiProperty({ type: Number, example: 30 })
  duration_minutes!: number;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;
}

export class ClinicServiceListMetaDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 42 })
  total!: number;

  @ApiProperty({ example: 5 })
  total_pages!: number;
}

export class ClinicServiceListDataDto {
  @ApiProperty({ type: ClinicServiceResponseDto, isArray: true })
  items!: ClinicServiceResponseDto[];

  @ApiProperty({ type: ClinicServiceListMetaDto })
  meta!: ClinicServiceListMetaDto;
}

export class ClinicServiceListResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: ClinicServiceListDataDto })
  data!: ClinicServiceListDataDto;
}

export class ClinicServiceDetailsResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: ClinicServiceResponseDto })
  data!: ClinicServiceResponseDto;
}
