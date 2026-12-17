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
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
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
  @ApiOperation({
    summary: 'Đăng nhập bằng email và mật khẩu',
  })
  @ApiBody({
    type: LoginDto,
    examples: {
      standard: {
        summary: 'Đăng nhập thành công',
        value: {
          email: 'customer@example.com',
          password: 'Password123!',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Đăng nhập thành công, trả về thông tin user và tokens.',
  })
  @ApiBadRequestResponse({
    description: 'Thông tin đăng nhập không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Email hoặc mật khẩu không chính xác.',
  })
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('register')
  @Public()
  @ApiOperation({
    summary: 'Đăng ký tài khoản CUSTOMER mới',
  })
  @ApiBody({
    type: RegisterDto,
    examples: {
      standard: {
        summary: 'Đăng ký tài khoản',
        value: {
          email: 'customer@example.com',
          password: 'Password123!',
          full_name: 'Nguyen Van A',
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Đăng ký tài khoản thành công.',
  })
  @ApiBadRequestResponse({
    description: 'Thông tin đăng ký không hợp lệ.',
  })
  @ApiConflictResponse({
    description: 'Email đã được sử dụng.',
  })
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post('refresh')
  @Public()
  @ApiOperation({
    summary: 'Làm mới access token',
    description:
      'Sử dụng refresh token hợp lệ để cấp access token mới và refresh token mới.',
  })
  @ApiBody({
    type: RefreshDto,
    examples: {
      standard: {
        summary: 'Làm mới token',
        value: {
          refresh_token: 'your_refresh_token',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Làm mới token thành công.',
  })
  @ApiBadRequestResponse({
    description: 'Refresh token không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Refresh token hết hạn, không hợp lệ hoặc đã bị thu hồi.',
  })
  refresh(@Body() refreshDto: RefreshDto) {
    return this.authService.refresh(refreshDto);
  }

  @Post('logout')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Đăng xuất tài khoản',
    description:
      'Thu hồi phiên đăng nhập thông qua refresh token và access token hiện tại nếu được cung cấp.',
  })
  @ApiBody({
    type: LogoutDto,
    examples: {
      standard: {
        summary: 'Đăng xuất',
        value: {
          refresh_token: 'your_refresh_token',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Đăng xuất thành công.',
  })
  @ApiBadRequestResponse({
    description: 'Thông tin đăng xuất không hợp lệ.',
  })
  @ApiUnauthorizedResponse({
    description: 'Access token không hợp lệ hoặc phiên đăng nhập không hợp lệ.',
  })
  logout(@Body() logoutDto: LogoutDto, @ExtractToken() accessToken?: string) {
    return this.authService.logout(logoutDto, accessToken);
  }

  @Get('google')
  @Public()
  @UseGuards(GoogleAuthGuard)
  @ApiOperation({
    summary: 'Bắt đầu đăng nhập bằng Google',
    description: 'Chuyển hướng người dùng đến trang xác thực Google OAuth 2.0.',
  })
  @ApiInternalServerErrorResponse({
    description: 'Không thể khởi tạo quá trình xác thực Google.',
  })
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
  @ApiOperation({
    summary: 'Google OAuth callback',
    description:
      'Xử lý kết quả xác thực từ Google. Khi thành công, chuyển hướng về frontend kèm access token, refresh token và roles trong URL fragment. Khi thất bại, chuyển hướng về trang login với error=oauth_failed.',
  })
  @ApiOkResponse({
    description: 'Xác thực Google thành công và chuyển hướng về frontend.',
  })
  @ApiUnauthorizedResponse({
    description: 'Xác thực Google thất bại.',
  })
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
