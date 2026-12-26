import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsUUID,
  IsString,
  MaxLength,
  IsDateString,
  Matches,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { VaccinationSource } from '../enums/vaccination-source.enum.js';

const scopes = ['mine', 'clinic', 'all'] as const;
const fields = [
  'administered_at',
  'next_due_at',
  'vaccine_name',
  'created_at',
] as const;
const orders = ['ASC', 'DESC'] as const;
const msg = (key: string) => ({
  message: i18nValidationMessage('validation.vaccinations.' + key),
});

export class QueryVaccinationDto extends BaseListDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsInt(msg('page'))
  @Min(1, msg('page'))
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 100), msg('page'))
  override page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsInt(msg('limit'))
  @Min(1, msg('limit'))
  @Max(100, msg('limit'))
  override limit = 10;

  @ApiPropertyOptional({ enum: fields, default: 'administered_at' })
  @IsString(msg('sort_by'))
  @IsIn(fields, msg('sort_by'))
  override sort_by: (typeof fields)[number] = 'administered_at';

  @ApiPropertyOptional({ enum: orders, default: 'DESC' })
  @IsString(msg('sort_order'))
  @IsIn(orders, msg('sort_order'))
  override sort_order: (typeof orders)[number] = 'DESC';

  @ApiPropertyOptional({
    type: String,
    enum: scopes,
    description: 'mine: CUSTOMER, clinic: CLINIC_ADMIN, all: ADMIN',
  })
  @IsOptional()
  @IsIn(scopes, msg('scope'))
  scope?: (typeof scopes)[number];

  @ApiPropertyOptional({ enum: VaccinationSource })
  @IsOptional()
  @IsEnum(VaccinationSource, msg('source'))
  source?: VaccinationSource;

  @ApiPropertyOptional({
    description: 'Tên thú cưng hoặc vaccine',
    maxLength: 100,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString(msg('search'))
  @MaxLength(100, msg('search'))
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', msg('pet_id'))
  pet_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', msg('clinic_id'))
  clinic_id?: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Ngày tiêm (YYYY-MM-DD), tính cả ngày này',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, msg('date'))
  @IsDateString({ strict: true }, msg('date'))
  from_date?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Ngày tiêm (YYYY-MM-DD), tính cả ngày này',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, msg('date'))
  @IsDateString({ strict: true }, msg('date'))
  to_date?: string;
}

export class QueryPetVaccinationHistoryDto extends PickType(
  QueryVaccinationDto,
  ['scope', 'page', 'limit'],
) {}
