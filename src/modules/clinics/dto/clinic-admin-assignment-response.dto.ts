import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import { ClinicAdminListItemDto } from './clinic-admin-list-item.dto.js';

export class ClinicAdminAssignmentResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: ClinicAdminListItemDto })
  data!: ClinicAdminListItemDto;
}
