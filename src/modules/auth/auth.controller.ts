import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Req,
  Res,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import type { OAuthProfile } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { ApiBearerAuth } from '@nestjs/swagger';
import { ExtractToken } from '../../common/decorators/extract-token.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import type { Request } from 'express';
import type { Response } from 'express';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Public()
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('register')
  @Public()
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post('refresh')
  @Public()
  refresh(@Body() refreshDto: RefreshDto) {
    return this.authService.refresh(refreshDto);
  }

  @Post('logout')
  @ApiBearerAuth()
  logout(@Body() logoutDto: LogoutDto, @ExtractToken() accessToken?: string) {
    return this.authService.logout(logoutDto, accessToken);
  }

  @Get('google')
  @Public()
  @UseGuards(GoogleAuthGuard)
  googleLogin() {}

  // @Get('google/callback')
  // @Public()
  // @UseGuards(GoogleAuthGuard)
  // googleCallback(@Req() req: Request & { user: OAuthProfile }) {
  //   return this.authService.oauthLogin(req.user);
  // }
  @Get('google/callback')
  @Public()
  @UseGuards(GoogleAuthGuard)
  async googleCallback(
    @Req() req: Request & { user: OAuthProfile },
    @Res() res: Response,
  ) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000'; // http://localhost:3000

    try {
      const session = await this.authService.oauthLogin(req.user);

      const params = new URLSearchParams({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        roles: (session.user.roles ?? []).map((r) => r.name).join(','),
      });

      return res.redirect(`${frontendUrl}/auth/callback#${params.toString()}`);
    } catch {
      return res.redirect(`${frontendUrl}/login?error=oauth_failed`);
    }
  }
}
