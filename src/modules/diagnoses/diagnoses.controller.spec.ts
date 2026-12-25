import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { DiagnosesController } from './diagnoses.controller.js';
import { DiagnosesService } from './diagnoses.service.js';

describe('DiagnosesController', () => {
  let controller: DiagnosesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DiagnosesController],
      providers: [
        {
          provide: DiagnosesService,
          useValue: {
            findAll: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            remove: vi.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<DiagnosesController>(DiagnosesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
