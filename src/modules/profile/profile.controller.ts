import { Controller, Get, Body, Patch, Req } from '@nestjs/common';
import { ProfileService } from './profile.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { ApiBearerAuth } from '@nestjs/swagger';
import { ChangePasswordProfile } from './dto/change-password-profile.js';

@Controller('profile')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN, RoleEnum.CUSTOMER)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  getProfile(@Req() req: RequestWithUser) {
    return this.profileService.findOne(req.user.sub);
  }

  @Patch()
  updateProfile(
    @Req() req: RequestWithUser,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    return this.profileService.update(req.user.sub, updateProfileDto);
  }

  @Patch('change-password')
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
