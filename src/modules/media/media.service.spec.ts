import { Test, TestingModule } from '@nestjs/testing';
import { I18nService } from 'nestjs-i18n';

import { MediaService } from './media.service.js';

describe('MediaService', () => {
  let service: MediaService;

  const imageKitMock = {};

  const i18nServiceMock = {
    t: vi.fn((key: string) => key),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        {
          provide: 'IMAGEKIT_CLIENT',
          useValue: imageKitMock,
        },
        {
          provide: I18nService,
          useValue: i18nServiceMock,
        },
      ],
    }).compile();

    service = module.get<MediaService>(MediaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
