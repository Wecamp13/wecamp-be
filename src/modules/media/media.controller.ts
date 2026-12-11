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
  @ApiOperation({ summary: 'Upload an image' })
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
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid image' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden' })
  @ApiResponse({
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    description: 'Image is too large',
  })
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: 'Image upload failed',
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
