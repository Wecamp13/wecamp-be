import { ApiProperty, OmitType } from '@nestjs/swagger';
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

export class PetListResponseDto extends OmitType(ApiResponseDto, ['data']) {
  @ApiProperty({ type: PetListItemDto, isArray: true })
  data!: PetListItemDto[];
}

export class PetDetailsResponseDto extends OmitType(ApiResponseDto, ['data']) {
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
