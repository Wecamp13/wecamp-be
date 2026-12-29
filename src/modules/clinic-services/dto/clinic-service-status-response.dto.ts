import { ApiProperty } from '@nestjs/swagger';

export class ClinicServiceStatusResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  clinic_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ nullable: true })
  symptoms!: string | null;

  @ApiProperty({ type: Number, example: 250000 })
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
