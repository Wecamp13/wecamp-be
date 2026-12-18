import { Module } from '@nestjs/common';
import { MediaService } from './media.service.js';
import { MediaController } from './media.controller.js';
import { ImageKitProvider } from './providers/imagekit.provider.js';

@Module({
  controllers: [MediaController],
  providers: [MediaService, ImageKitProvider],
  exports: [MediaService],
})
export class MediaModule {}
