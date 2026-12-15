import { Controller, Get, Param, Req, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import {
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
