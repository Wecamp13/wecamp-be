import { ConfigService } from '@nestjs/config';
import ImageKit from '@imagekit/nodejs';
import type { Provider } from '@nestjs/common';
import { IMAGEKIT_CLIENT } from '../media.constants.js';

export const ImageKitProvider: Provider = {
  provide: IMAGEKIT_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): ImageKit => {
    const privateKey = configService.getOrThrow<string>('IMAGEKIT_PRIVATE_KEY');

    configService.getOrThrow<string>('IMAGEKIT_URL_ENDPOINT');

    return new ImageKit({ privateKey });
  },
};
