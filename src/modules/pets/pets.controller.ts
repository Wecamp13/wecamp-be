import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import {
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { CreatePetDto } from './dto/create-pet.dto.js';
import { PetSpecies } from './enums/pet-species.enum.js';
import {
  CreatedPetResponseDto,
  PetDetailsResponseDto,
  PetListResponseDto,
} from './dto/pet-list-item.dto.js';
import type { PetListItemDto } from './dto/pet-list-item.dto.js';
import { ParsePetIdPipe } from './parse-pet-id.pipe.js';
import { PetsAccessExceptionFilter } from './pets-access-exception.filter.js';
import { PetsService } from './pets.service.js';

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
    @Body(
      new ValidationPipe({
        expectedType: CreatePetDto,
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
      }),
    )
    dto: Readonly<CreatePetDto>,
  ): Promise<PetListItemDto> {
    return this.petsService.create(request.user.sub, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Lấy danh sách thú cưng của khách hàng đang đăng nhập',
  })
  @ApiOkResponse({
    description: 'Danh sách thú cưng của khách hàng, có thể là danh sách rỗng.',
    type: PetListResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò CUSTOMER được xem danh sách thú cưng.',
  })
  findMine(@Req() request: RequestWithUser): Promise<PetListItemDto[]> {
    return this.petsService.findOwnedBy(request.user.sub);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Xem chi tiết thú cưng của khách hàng đang đăng nhập',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({
    description: 'Hồ sơ thú cưng thuộc tài khoản đang đăng nhập.',
    type: PetDetailsResponseDto,
  })
  @ApiBadRequestResponse({ description: 'ID thú cưng không hợp lệ.' })
  @ApiUnauthorizedResponse({
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiForbiddenResponse({
    description:
      'Chỉ tài khoản có vai trò CUSTOMER được xem chi tiết thú cưng.',
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy thú cưng.' })
  findOne(
    @Param('id', ParsePetIdPipe) id: string,
    @Req() request: RequestWithUser,
  ): Promise<PetListItemDto> {
    return this.petsService.findOneOwnedBy(id, request.user.sub);
  }
}
