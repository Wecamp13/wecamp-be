import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Req,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import { I18nContext } from 'nestjs-i18n';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import {
  PetDetailsResponseDto,
  PetListResponseDto,
} from './dto/pet-list-item.dto.js';
import { QueryPetDto } from './dto/query-pet.dto.js';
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
}
