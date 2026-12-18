import {
  BadRequestException,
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
  ValidationPipe,
} from '@nestjs/common';
import {
  I18nContext,
  I18nValidationExceptionFilter,
  i18nValidationErrorFactory,
} from 'nestjs-i18n';
import {
  ApiBadGatewayResponse,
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';

import { CreatePetDto } from './dto/create-pet.dto.js';
import {
  CreatedPetResponseDto,
  PetDetailsResponseDto,
  PetListItemDto,
  PetListResponseDto,
  UpdatedPetResponseDto,
} from './dto/pet-list-item.dto.js';
import { QueryPetDto } from './dto/query-pet.dto.js';
import { UpdatePetDto } from './dto/update-pet.dto.js';
import { PetSpecies } from './enums/pet-species.enum.js';
import { ParsePetIdPipe } from './parse-pet-id.pipe.js';
import { PetsAccessExceptionFilter } from './pets-access-exception.filter.js';
import { PetsService } from './pets.service.js';

function petBodyPipe(expectedType: typeof CreatePetDto | typeof UpdatePetDto) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors) => {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation) {
          error.constraints.whitelistValidation =
            'validation.pets.unexpected_field';
        }
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}

@ApiTags('Pets')
@ApiBearerAuth()
@Roles(RoleEnum.CUSTOMER)
@UseFilters(PetsAccessExceptionFilter)
@Controller('pets')
export class PetsController {
  constructor(private readonly petsService: PetsService) {}

  @Post()
  @ApiOperation({ summary: 'Đăng ký thú cưng cho khách hàng đang đăng nhập' })
  @ApiBody({
    type: CreatePetDto,
    examples: {
      standard: {
        summary: 'Loài có sẵn',
        value: { name: 'Milo', species: PetSpecies.DOG },
      },
      other: {
        summary: 'Loài khác',
        value: {
          name: 'Mochi',
          species: PetSpecies.OTHER,
          species_other: 'Rùa',
        },
      },
    },
  })
  @ApiCreatedResponse({
    type: CreatedPetResponseDto,
    description: 'Đăng ký thú cưng thành công.',
  })
  @ApiBadRequestResponse({
    description:
      'Có trường thừa, thông tin thú cưng hoặc ảnh đại diện không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Chỉ tài khoản có vai trò CUSTOMER được đăng ký thú cưng.',
  })
  @ApiBadGatewayResponse({ description: 'Không thể kiểm tra ảnh đại diện.' })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  create(
    @Req() request: RequestWithUser,
    // Readonly emits Object metadata so only the localized pipe validates this DTO.
    @Body(petBodyPipe(CreatePetDto))
    dto: Readonly<CreatePetDto>,
  ): Promise<PetListItemDto> {
    return this.petsService.create(request.user.sub, dto);
  }

  @Patch(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary:
      'Cập nhật thú cưng của mình (CUSTOMER) hoặc của bất kỳ chủ nuôi nào (ADMIN).',
    description:
      'Gửi ít nhất một trường. Trường bỏ qua sẽ giữ nguyên. Gửi null để xóa thông tin tùy chọn. Không được đổi chủ nuôi. Nếu ảnh không hợp lệ, toàn bộ thay đổi bị từ chối.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({
    type: UpdatePetDto,
    examples: {
      profile: {
        summary: 'Đổi tên và cân nặng',
        value: { name: 'Milo', weight: 5.2 },
      },
      other: {
        summary: 'Đổi loài',
        value: { species: PetSpecies.OTHER, species_other: 'Rùa' },
      },
      removeAvatar: {
        summary: 'Gỡ ảnh đại diện',
        value: { avatar_file_id: null },
      },
    },
  })
  @ApiOkResponse({
    type: UpdatedPetResponseDto,
    description: 'Hồ sơ thú cưng sau khi cập nhật.',
  })
  @ApiBadRequestResponse({
    description: 'ID, thông tin cập nhật hoặc ảnh đại diện không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Bạn không có quyền cập nhật thú cưng.',
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy thú cưng.' })
  @ApiBadGatewayResponse({ description: 'Không thể kiểm tra ảnh đại diện.' })
  @UseFilters(new I18nValidationExceptionFilter({ detailedErrors: false }))
  update(
    @Param('id', ParsePetIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body(petBodyPipe(UpdatePetDto)) dto: Readonly<UpdatePetDto>,
  ): Promise<UpdatedPetResponseDto['data']> {
    return this.petsService.update(id, request.user, dto);
  }

  @Get()
  @Roles(RoleEnum.ADMIN, RoleEnum.CUSTOMER)
  @ApiQuery({ type: QueryPetDto })
  @ApiOperation({
    summary:
      'Tìm và phân trang thú cưng. ADMIN xem tất cả, CUSTOMER xem thú cưng của mình.',
  })
  @ApiOkResponse({
    description: 'Danh sách thú cưng chưa bị xóa và thông tin phân trang.',
    type: PetListResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Bạn không có quyền xem thông tin thú cưng.',
  })
  @ApiBadRequestResponse({ description: 'Tham số truy vấn không hợp lệ.' })
  findAll(
    @Req() request: RequestWithUser,
    @Query(
      new ValidationPipe({
        expectedType: QueryPetDto,
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
        exceptionFactory: (errors) =>
          new BadRequestException(
            errors.map(({ property }) =>
              I18nContext.current()!.t('errors.pets.invalid_query', {
                args: { field: property },
              }),
            ),
          ),
      }),
    )
    query: Readonly<QueryPetDto>,
  ): Promise<PetListResponseDto['data']> {
    return this.petsService.findAll(request.user, query);
  }

  @Get(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Xem chi tiết thú cưng. CUSTOMER chỉ xem thú cưng của mình.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Hồ sơ thú cưng kèm thông tin liên hệ của chủ nuôi cho ADMIN.',
    type: PetDetailsResponseDto,
  })
  @ApiBadRequestResponse({ description: 'ID thú cưng không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description: 'Bạn không có quyền xem thông tin thú cưng.',
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy thú cưng.' })
  findOne(
    @Param('id', ParsePetIdPipe) id: string,
    @Req() request: RequestWithUser,
  ): Promise<PetDetailsResponseDto['data']> {
    return this.petsService.findOne(id, request.user);
  }

  @Delete(':id')
  @Roles(RoleEnum.ADMIN, RoleEnum.CUSTOMER)
  @ApiOperation({
    summary: 'Xóa mềm thú cưng. CUSTOMER chỉ được xóa thú cưng của mình.',
    description:
      'ADMIN có thể xóa thú cưng của mọi chủ nuôi. Lịch hẹn, bệnh án và lịch sử chăm sóc vẫn được giữ nguyên.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Xóa thú cưng thành công.',
    schema: {
      type: 'object',
      required: ['code', 'message', 'data'],
      properties: {
        code: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Success' },
        data: { type: 'object', nullable: true, example: null },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'ID thú cưng không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({ description: 'Bạn không có quyền xóa thú cưng.' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy thú cưng.' })
  remove(
    @Param('id', ParsePetIdPipe) id: string,
    @Req() request: RequestWithUser,
  ): Promise<null> {
    return this.petsService.remove(id, request.user);
  }
}
