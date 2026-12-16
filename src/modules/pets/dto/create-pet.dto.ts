import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  ValidateBy,
  isDateString,
  isNumber,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { PetGender } from '../enums/pet-gender.enum.js';
import { PetSpecies } from '../enums/pet-species.enum.js';

function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

function optionalText(input: { value: unknown }) {
  const text = trimText(input);
  return text === '' ? null : text;
}

export class CreatePetDto {
  @ApiProperty({ example: 'Milo' })
  @Transform(trimText)
  @Matches(/\S/, { message: i18nValidationMessage('validation.pets.name') })
  name!: string;

  @ApiProperty({ enum: PetSpecies, example: PetSpecies.DOG })
  @Transform(trimText)
  @IsEnum(PetSpecies, {
    message: i18nValidationMessage('validation.pets.species'),
  })
  species!: PetSpecies;

  @ApiPropertyOptional({
    description:
      'Bắt buộc nhập tên loài khi species là Other. Với các loài khác, bỏ trường này.',
    example: 'Rùa',
  })
  @Transform(trimText)
  @ValidateBy(
    {
      name: 'otherSpecies',
      validator: {
        validate(value: unknown, args) {
          const pet = args?.object as CreatePetDto;
          return pet.species === PetSpecies.OTHER
            ? typeof value === 'string' && value.length > 0
            : value === undefined;
        },
      },
    },
    { message: i18nValidationMessage('validation.pets.species_other') },
  )
  species_other?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(optionalText)
  @IsString({ message: i18nValidationMessage('validation.pets.breed') })
  breed?: string | null;

  @ApiPropertyOptional({ enum: PetGender, nullable: true })
  @IsOptional()
  @IsEnum(PetGender, {
    message: i18nValidationMessage('validation.pets.gender'),
  })
  gender?: PetGender | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: '2023-05-20',
  })
  @IsOptional()
  @ValidateBy(
    {
      name: 'petBirthDate',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(value) &&
          value >= '0001-01-01' &&
          isDateString(value, { strict: true }) &&
          value <= new Date().toISOString().slice(0, 10),
      },
    },
    { message: i18nValidationMessage('validation.pets.date_of_birth') },
  )
  date_of_birth?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    exclusiveMinimum: true,
    example: 12.5,
  })
  @IsOptional()
  @ValidateBy(
    {
      name: 'petWeight',
      validator: { validate: (value: unknown) => isNumber(value) && value > 0 },
    },
    { message: i18nValidationMessage('validation.pets.weight') },
  )
  weight?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(optionalText)
  @IsString({ message: i18nValidationMessage('validation.pets.color') })
  color?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(optionalText)
  @IsString({ message: i18nValidationMessage('validation.pets.notes') })
  notes?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'fileId từ POST /api/media/images với purpose AVATAR_PET.',
  })
  @IsOptional()
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: i18nValidationMessage('validation.pets.avatar_file_id'),
  })
  avatar_file_id?: string | null;
}
