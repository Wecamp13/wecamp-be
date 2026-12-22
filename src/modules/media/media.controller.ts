import {
  Body,
  Controller,
  HttpStatus,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { UploadImageDto } from './dto/upload-image.dto.js';
import { UploadImageResponseDto } from './dto/upload-image-response.dto.js';
import { MediaPurpose } from './enums/media-purpose.enum.js';
import { MAX_IMAGE_SIZE_BYTES } from './media.constants.js';
import { MediaService } from './media.service.js';
import type { UploadedImageFile } from './types/uploaded-image-file.type.js';

@ApiTags('Media')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('images')
  @ApiOperation({
    summary: 'Tải ảnh lên hệ thống',
    description: `
Hỗ trợ 3 loại ảnh thông qua trường \`purpose\`:
- **AVATAR**: Ảnh đại diện người dùng - (ADMIN || CLINIC_ADMIN || CUSTOMER)
- **CLINIC_IMAGE**: Ảnh phòng khám - (ADMIN || CLINIC_ADMIN || CUSTOMER)
- **AVATAR_PET**: Ảnh đại diện thú cưng - (ADMIN || CUSTOMER)`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'purpose'],
      properties: {
        file: { type: 'string', format: 'binary' },
        purpose: { type: 'string', enum: Object.values(MediaPurpose) },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: UploadImageResponseDto,
    description: 'Tải ảnh lên thành công.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Ảnh tải lên không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Bạn không có quyền thực hiện thao tác này.',
  })
  @ApiResponse({
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    description: 'Dung lượng ảnh vượt quá giới hạn cho phép.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: 'Không thể tải ảnh lên dịch vụ lưu trữ.',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
    }),
  )
  uploadImage(
    @UploadedFile() file: UploadedImageFile | undefined,
    @Body() dto: UploadImageDto,
    @Req() request: RequestWithUser,
  ) {
    return this.mediaService.uploadImage(file, dto.purpose, request.user);
  }
}
