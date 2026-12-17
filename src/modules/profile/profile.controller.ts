import { Body, Controller, Get, HttpStatus, Patch, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ProfileService } from './profile.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { ChangePasswordProfile } from './dto/change-password-profile.js';

@ApiTags('Profile')
@Controller('profile')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy thông tin hồ sơ cá nhân' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Lấy thông tin hồ sơ thành công.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  getProfile(@Req() req: RequestWithUser) {
    return this.profileService.findOne(req.user.sub);
  }

  @Patch()
  @ApiOperation({ summary: 'Cập nhật thông tin hồ sơ cá nhân' })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cập nhật hồ sơ thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dữ liệu cập nhật không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  updateProfile(
    @Req() req: RequestWithUser,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    return this.profileService.update(req.user.sub, updateProfileDto);
  }

  @Patch('change-password')
  @ApiOperation({ summary: 'Đổi mật khẩu tài khoản' })
  @ApiBody({ type: ChangePasswordProfile })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Đổi mật khẩu thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dữ liệu không hợp lệ hoặc mật khẩu hiện tại không chính xác.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  changePassword(
    @Req() req: RequestWithUser,
    @Body() changePasswordProfile: ChangePasswordProfile,
  ) {
    return this.profileService.changePassword(
      req.user.sub,
      changePasswordProfile,
    );
  }
}
