import { Test, TestingModule } from '@nestjs/testing';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

describe('ProfileController', () => {
  let controller: ProfileController;
  const profileServiceMock = {
    findOne: vi.fn(),
    update: vi.fn(),
    changePassword: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProfileController],
      providers: [
        {
          provide: ProfileService,
          useValue: profileServiceMock,
        },
      ],
    }).compile();

    controller = module.get<ProfileController>(ProfileController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates changePassword to the service with the authenticated user id', async () => {
    const dto = {
      old_password: 'CurrentPassword1',
      new_password: 'NewPassword123',
      confirm_password: 'NewPassword123',
    };

    await controller.changePassword({ user: { sub: 'user-1' } } as never, dto);

    expect(profileServiceMock.changePassword).toHaveBeenCalledWith(
      'user-1',
      dto,
    );
  });
});
