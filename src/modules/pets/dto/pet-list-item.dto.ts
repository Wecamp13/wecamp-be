import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import type { PaginationResult } from '../../../common/base/interface/pagination-result.interface.js';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';

export class PetListItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Milo' })
  name!: string;

  @ApiProperty({ example: 'Dog' })
  species!: string;

  @ApiProperty({ type: String, nullable: true })
  breed!: string | null;

  @ApiProperty({ type: String, nullable: true })
  gender!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  date_of_birth!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 4.25 })
  weight!: number | null;

  @ApiProperty({ type: String, nullable: true })
  color!: string | null;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty({ type: String, format: 'uri', nullable: true })
  avatar_url!: string | null;
}

class PetOwnerDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  full_name!: string;
}

class PetOwnerDetailsDto extends PetOwnerDto {
  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;
}

export class PetSummaryDto extends PetListItemDto {
  @ApiPropertyOptional({ description: 'Chỉ dành cho ADMIN.' })
  owner?: PetOwnerDto;
}

export class PetDetailsDto extends PetListItemDto {
  @ApiPropertyOptional({ description: 'Chỉ dành cho ADMIN.' })
  owner?: PetOwnerDetailsDto;
}

class PetPageMetaDto {
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  limit!: number;
  @ApiProperty()
  total_pages!: number;
}

class PetPageDto implements PaginationResult<PetSummaryDto> {
  @ApiProperty({ type: [PetSummaryDto] })
  items!: PetSummaryDto[];

  @ApiProperty()
  meta!: PetPageMetaDto;
}

export class PetListResponseDto extends OmitType(ApiResponseDto, ['data']) {
  @ApiProperty()
  data!: PetPageDto;
}

export class PetDetailsResponseDto extends OmitType(ApiResponseDto, ['data']) {
  @ApiProperty({ type: PetDetailsDto })
  data!: PetDetailsDto;
}

export class UpdatedPetResponseDto extends OmitType(ApiResponseDto, ['data']) {
  @ApiProperty({ type: PetListItemDto })
  data!: PetListItemDto;
}

export class CreatedPetResponseDto extends OmitType(ApiResponseDto, [
  'code',
  'data',
]) {
  @ApiProperty({ example: 201 })
  code!: number;

  @ApiProperty({ type: PetListItemDto })
  data!: PetListItemDto;
}
