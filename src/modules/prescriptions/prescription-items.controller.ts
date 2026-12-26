import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseFilters,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  I18nValidationExceptionFilter,
  i18nValidationErrorFactory,
} from 'nestjs-i18n';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { CreatePrescriptionItemDto } from './dto/create-prescription-item.dto.js';
import {
  CreatedPrescriptionItemResponseDto,
  DeletedPrescriptionResponseDto,
  PrescriptionItemListResponseDto,
  UpdatedPrescriptionItemResponseDto,
  type PrescriptionItemDto,
  type PrescriptionItemListDto,
} from './dto/prescription-response.dto.js';
import { QueryPrescriptionItemDto } from './dto/query-prescription-item.dto.js';
import { UpdatePrescriptionItemDto } from './dto/update-prescription-item.dto.js';
import { PatchPrescriptionItemBodyGuard } from './guards/patch-prescription-item-body.guard.js';
import { ParsePrescriptionIdPipe } from './parse-prescription-id.pipe.js';
import { ParsePrescriptionItemIdPipe } from './parse-prescription-item-id.pipe.js';
import { PrescriptionsService } from './prescriptions.service.js';

function localizedPipe(
  expectedType: new () => object,
  unexpectedKey: string,
  options: { stopAtFirstError?: boolean } = {},
) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    ...options,
    exceptionFactory: (errors) => {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation) {
          error.constraints.whitelistValidation = unexpectedKey;
        }
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}

const createBodyPipe = localizedPipe(
  CreatePrescriptionItemDto,
  'validation.prescriptions.unexpected_field',
);

const updateBodyPipe = localizedPipe(
  UpdatePrescriptionItemDto,
  'validation.prescriptions.unexpected_field',
);

const listQueryPipe = localizedPipe(
  QueryPrescriptionItemDto,
  'validation.prescriptions.unexpected_query',
  { stopAtFirstError: true },
);

const viewRoles = [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER];
const writeRoles = [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN];

@ApiTags('Prescription Items')
@ApiBearerAuth()
@Controller()
export class PrescriptionItemsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get('prescriptions/:prescriptionId/items')
  @Roles(...viewRoles)
  @ApiOperation({
    summary: 'List items of a prescription',
    description:
      'Returns one page of items, sorted by the requested field and then by id. A prescription without items, or a page past the end, returns an empty list. CLINIC_ADMIN can view assigned clinics. CUSTOMER can view visits they requested for their own pets.',
  })
  @ApiParam({
    name: 'prescriptionId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiQuery({ type: QueryPrescriptionItemDto })
  @ApiOkResponse({ type: PrescriptionItemListResponseDto })
  @ApiBadRequestResponse({
    description: 'The prescription ID or query parameters are invalid.',
  })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Your account cannot view these prescription items.',
  })
  @ApiNotFoundResponse({
    description: 'The prescription was not found or you cannot access it.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  listItems(
    @Param('prescriptionId', ParsePrescriptionIdPipe) prescriptionId: string,
    @Req() request: RequestWithUser,
    @Query(listQueryPipe) query: Readonly<QueryPrescriptionItemDto>,
  ): Promise<PrescriptionItemListDto> {
    return this.prescriptions.listItems(prescriptionId, query, request.user);
  }

  @Post('prescriptions/:prescriptionId/items')
  @Roles(...writeRoles)
  @ApiOperation({
    summary: 'Add a medication to a prescription',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501. prescription_id comes from the path and is not accepted in the body.',
  })
  @ApiParam({
    name: 'prescriptionId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiBody({ type: CreatePrescriptionItemDto })
  @ApiCreatedResponse({ type: CreatedPrescriptionItemResponseDto })
  @ApiBadRequestResponse({
    description: 'The prescription ID or request body is invalid.',
  })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only ADMIN or CLINIC_ADMIN can add a prescription item.',
  })
  @ApiNotFoundResponse({ description: 'The prescription was not found.' })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  addItem(
    @Param('prescriptionId', ParsePrescriptionIdPipe) prescriptionId: string,
    @Req() request: RequestWithUser,
    @Body(createBodyPipe) dto: Readonly<CreatePrescriptionItemDto>,
  ): Promise<PrescriptionItemDto> {
    return this.prescriptions.addItem(prescriptionId, dto, request.user);
  }

  @Patch('prescription-items/:id')
  @Roles(...writeRoles)
  @UseGuards(PatchPrescriptionItemBodyGuard)
  @ApiOperation({
    summary: 'Update medication information',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501. Send at least one editable field. Omitted fields keep their values. prescription_id cannot be changed.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ type: UpdatePrescriptionItemDto })
  @ApiOkResponse({ type: UpdatedPrescriptionItemResponseDto })
  @ApiBadRequestResponse({
    description:
      'The prescription item ID is invalid, the body is empty, or a field is invalid.',
  })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only ADMIN or CLINIC_ADMIN can update a prescription item.',
  })
  @ApiNotFoundResponse({ description: 'The prescription item was not found.' })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  updateItem(
    @Param('id', ParsePrescriptionItemIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body(updateBodyPipe) dto: Readonly<UpdatePrescriptionItemDto>,
  ): Promise<PrescriptionItemDto> {
    return this.prescriptions.updateItem(id, dto, request.user);
  }

  @Delete('prescription-items/:id')
  @Roles(...writeRoles)
  @ApiOperation({
    summary: 'Remove a medication from a prescription',
    description:
      'Not implemented yet. After authentication, role checks and validation, this scaffold returns 501.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ type: DeletedPrescriptionResponseDto })
  @ApiBadRequestResponse({
    description: 'The prescription item ID is invalid.',
  })
  @ApiUnauthorizedResponse({
    description: 'You are not signed in or your session is invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only ADMIN or CLINIC_ADMIN can remove a prescription item.',
  })
  @ApiNotFoundResponse({ description: 'The prescription item was not found.' })
  @ApiResponse({
    status: 501,
    description: 'This prescriptions endpoint is not implemented yet.',
  })
  removeItem(
    @Param('id', ParsePrescriptionItemIdPipe) id: string,
    @Req() request: RequestWithUser,
  ): Promise<null> {
    return this.prescriptions.removeItem(id, request.user);
  }
}
