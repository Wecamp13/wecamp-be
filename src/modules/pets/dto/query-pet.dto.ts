import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { PetGender } from '../enums/pet-gender.enum.js';

const sortFields = ['created_at', 'name', 'date_of_birth'];

function trim({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class QueryPetDto extends BaseListDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 100))
  override page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsInt()
  @Min(1)
  @Max(100)
  override limit = 10;

  @ApiPropertyOptional({ enum: sortFields, default: 'created_at' })
  @IsIn(sortFields)
  override sort_by = 'created_at';

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  override sort_order: 'ASC' | 'DESC' = 'DESC';

  @ApiPropertyOptional({
    description:
      'Tìm theo tên thú cưng. ADMIN có thể tìm thêm theo tên, email hoặc số điện thoại của chủ nuôi.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description:
      'Lọc theo tên loài, không phân biệt chữ hoa và chữ thường. ADMIN có thể dùng Other để lọc toàn bộ nhóm loài khác.',
    example: 'Other',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  species?: string;

  @ApiPropertyOptional({ enum: PetGender })
  @IsOptional()
  @IsEnum(PetGender)
  gender?: PetGender;

  @ApiPropertyOptional({ format: 'uuid', description: 'Chỉ dành cho ADMIN.' })
  @IsOptional()
  @IsUUID()
  owner_user_id?: string;
}
