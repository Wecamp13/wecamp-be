import {
  ConflictException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import type { ConfigService } from '@nestjs/config';
import { createChatbotThrottlerOptions } from './chatbot-ai.config.js';
import { ChatbotController } from './chatbot.controller.js';
import { ChatbotService } from './chatbot.service.js';
import type { ChatResponseDto } from './dto/chat-response.dto.js';

const sessionId = '8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11';

const serviceResponse: ChatResponseDto = {
  session_id: sessionId,
  reply: 'Hiện có Sunrise Pet Clinic phù hợp với triệu chứng của mèo.',
  recommendations: [
    {
      clinic: {
        id: '10000000-0000-4000-8000-000000000001',
        name: 'Sunrise Pet Clinic',
        description: 'Full-service companion animal clinic.',
        address: '18 Nguyen Hue, District 1',
        city: 'Ho Chi Minh City',
        phone: '0909000001',
        email: 'sunrise@example.com',
        logo_url: null,
      },
      services: [
        {
          id: '20000000-0000-4000-8000-000000000001',
          name: 'General Check-up',
          description: null,
          symptoms: 'Sốt, nôn, bỏ ăn',
          price: '200000.00',
          duration_minutes: 30,
        },
      ],
      reasons: ['Có dịch vụ General Check-up phù hợp với tiêu hoá'],
      score: 6,
      matched_on: 'symptom',
    },
  ],
  meta: { tools_used: ['recommend_clinics'], degraded: false },
};

async function createChatbotApp(
  limit: string,
  chat: ReturnType<typeof vi.fn>,
): Promise<{ app: INestApplication<App>; chat: ReturnType<typeof vi.fn> }> {
  const config = {
    get: vi.fn((key: string) => {
      if (key === 'CHATBOT_RATE_LIMIT_PER_MINUTE') {
        return limit;
      }

      return undefined;
    }),
  } as unknown as ConfigService;

  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot(createChatbotThrottlerOptions(config))],
    controllers: [ChatbotController],
    providers: [{ provide: ChatbotService, useValue: { chat } }],
  }).compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  // Trong test cho phép Express tin X-Forwarded-For để mô phỏng nhiều IP client.
  app.getHttpAdapter().getInstance().set('trust proxy', true);
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
  await app.init();

  return { app, chat };
}

describe('ChatbotController (POST /api/chatbot/chat)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('validation, envelope và response', () => {
    let app: INestApplication<App>;
    let chat: ReturnType<typeof vi.fn>;

    beforeAll(async () => {
      chat = vi.fn().mockImplementation(async (dto: { session_id?: string }) => ({
        session_id: dto.session_id ?? sessionId,
        reply: serviceResponse.reply,
        recommendations: serviceResponse.recommendations,
        meta: serviceResponse.meta,
      }));
      ({ app, chat } = await createChatbotApp('1000', chat));
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      chat.mockClear();
    });

    it('trả 200 với envelope { code, message, data } và gọi service với DTO đã trim', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ message: '  Mèo nhà mình bị nôn, nên đi khám ở đâu?  ' })
        .expect(200);

      expect(response.body).toMatchObject({
        code: 200,
        message: 'Success',
        data: serviceResponse,
      });
      expect(chat).toHaveBeenCalledTimes(1);
      const arg = chat.mock.calls[0]![0] as { message: string; session_id?: string };
      expect(arg.message).toBe('Mèo nhà mình bị nôn, nên đi khám ở đâu?');
      expect(arg.session_id).toBeUndefined();
    });

    it('nhận session_id hợp lệ và truyền xuống service', async () => {
      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ session_id: sessionId, message: 'Phòng đó có dịch vụ gì?' })
        .expect(200);

      expect(chat.mock.calls[0]![0]).toMatchObject({ session_id: sessionId });
    });

    it('nhận locale hợp lệ (vi/en) và truyền xuống service; locale khác → 400', async () => {
      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ message: 'My dog is vomiting', locale: ' EN ' })
        .expect(200);

      expect(chat.mock.calls[0]![0]).toMatchObject({ locale: 'en' });

      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ message: 'My dog is vomiting', locale: 'fr' })
        .expect(400);

      expect(chat).toHaveBeenCalledTimes(1);
    });

    it('message rỗng hoặc chỉ khoảng trắng → 400, không gọi service', async () => {
      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ message: '   ' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({})
        .expect(400);

      expect(chat).not.toHaveBeenCalled();
    });

    it('message quá 1000 ký tự → 400, không gọi service', async () => {
      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ message: 'a'.repeat(1001) })
        .expect(400);

      expect(chat).not.toHaveBeenCalled();
    });

    it('session_id không phải UUID → 400, không gọi service', async () => {
      await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ session_id: 'not-a-uuid', message: 'Xin chào' })
        .expect(400);

      expect(chat).not.toHaveBeenCalled();
    });

    it('service ném 409/503 → trả đúng status và format lỗi', async () => {
      chat.mockRejectedValueOnce(
        new ConflictException('Phiên chat đang xử lý một yêu cầu khác'),
      );

      const response = await request(app.getHttpServer())
        .post('/api/chatbot/chat')
        .send({ message: 'Xin chào' })
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        message: expect.stringContaining('Phiên chat đang xử lý'),
      });
    });
  });

  describe('rate limit theo IP và theo session', () => {
    let app: INestApplication<App>;
    let chat: ReturnType<typeof vi.fn>;

    beforeAll(async () => {
      chat = vi.fn().mockResolvedValue(serviceResponse);
      ({ app, chat } = await createChatbotApp('2', chat));
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      chat.mockClear();
    });

    it('vượt 2 request/phút cho cùng session → request thứ 3 bị 429', async () => {
      const body = { session_id: sessionId, message: 'Xin chào' };
      const server = app.getHttpServer();

      await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.0.0.1')
        .send(body)
        .expect(200);
      await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.0.0.1')
        .send(body)
        .expect(200);

      const blocked = await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.0.0.2')
        .send(body)
        .expect(429);

      expect(chat).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(blocked.body)).toContain('quá nhiều yêu cầu');
    });

    it('cùng IP nhưng session khác vẫn bị chặn bởi giới hạn theo IP', async () => {
      const server = app.getHttpServer();

      await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.1.1.1')
        .send({
          session_id: '44444444-4444-4444-8444-444444444444',
          message: 'Xin chào',
        })
        .expect(200);
      await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.1.1.1')
        .send({
          session_id: '55555555-5555-4555-8555-555555555555',
          message: 'Xin chào',
        })
        .expect(200);

      await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.1.1.1')
        .send({
          session_id: '22222222-2222-4222-8222-222222222222',
          message: 'Xin chào',
        })
        .expect(429);
    });

    it('IP mới + session mới vẫn được phép', async () => {
      const server = app.getHttpServer();

      await request(server)
        .post('/api/chatbot/chat')
        .set('x-forwarded-for', '10.9.9.9')
        .send({
          session_id: '33333333-3333-4333-8333-333333333333',
          message: 'Giá tiêm phòng?',
        })
        .expect(200);
    });
  });
});
