import type { ConfigService } from '@nestjs/config';
import type { AiModelDefinition } from '@nestjs/ai';
import type { ThrottlerOptions } from '@nestjs/throttler';
import { vi } from 'vitest';
import {
  createChatbotAiOptions,
  createChatbotThrottlerOptions,
} from './chatbot-ai.config.js';

function createConfig(values: Record<string, string | undefined> = {}) {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('createChatbotAiOptions', () => {
  function modelIdOf(definition: AiModelDefinition): string | undefined {
    const model = definition.model as unknown as {
      modelId?: string;
      model?: { modelId?: string };
    };

    return model.modelId ?? model.model?.modelId;
  }

  it('cấu hình Groq mặc định: gpt-oss-120b + fallback gpt-oss-20b, timeout/retry/fallback', () => {
    const options = createChatbotAiOptions(createConfig());
    const models = options.models as Record<string, AiModelDefinition>;

    expect(Object.keys(models).sort()).toEqual(['default', 'fallback']);
    expect(modelIdOf(models.default!)).toBe('openai/gpt-oss-120b');
    expect(modelIdOf(models.fallback!)).toBe('openai/gpt-oss-20b');
    expect(models.default.fallback).toBe('fallback');
    expect(models.fallback.fallback).toBeUndefined();
    expect(models.default.timeout).toBe('25s');
    expect(models.fallback.timeout).toBe('25s');
    expect(models.default.retry).toMatchObject({ attempts: 2 });
    expect(models.fallback.retry).toMatchObject({ attempts: 2 });
    expect(models.default.maxOutputTokens).toBeGreaterThanOrEqual(800);
  });

  it('đọc GROQ_MODEL / GROQ_FALLBACK_MODEL từ env và không crash khi thiếu GROQ_API_KEY', () => {
    const options = createChatbotAiOptions(
      createConfig({
        GROQ_MODEL: 'custom/primary',
        GROQ_FALLBACK_MODEL: 'custom/fallback',
        GROQ_API_KEY: '',
      }),
    );
    const models = options.models as Record<string, AiModelDefinition>;

    expect(modelIdOf(models.default!)).toBe('custom/primary');
    expect(modelIdOf(models.fallback!)).toBe('custom/fallback');
  });
});

describe('createChatbotThrottlerOptions', () => {
  function getThrottlers(value?: string): ThrottlerOptions[] {
    const options = createChatbotThrottlerOptions(
      createConfig(
        value === undefined ? {} : { CHATBOT_RATE_LIMIT_PER_MINUTE: value },
      ),
    );

    if (Array.isArray(options)) {
      throw new Error('Mong đợi object có throttlers');
    }

    return options.throttlers;
  }

  it('mặc định 15 request/phút cho cả IP và session', () => {
    const throttlers = getThrottlers();

    expect(throttlers).toHaveLength(2);
    expect(throttlers.map((item) => item.name)).toEqual(['ip', 'session']);
    for (const throttler of throttlers) {
      expect(throttler.limit).toBe(15);
      expect(throttler.ttl).toBe(60_000);
    }
  });

  it('đọc CHATBOT_RATE_LIMIT_PER_MINUTE; giá trị không hợp lệ dùng mặc định', () => {
    expect(getThrottlers('30').map((item) => item.limit)).toEqual([30, 30]);
    expect(getThrottlers('0').map((item) => item.limit)).toEqual([15, 15]);
    expect(getThrottlers('-5').map((item) => item.limit)).toEqual([15, 15]);
    expect(getThrottlers('abc').map((item) => item.limit)).toEqual([15, 15]);
  });

  it('ip tracker lấy từ req.ip rồi tới socket.remoteAddress, không tin header X-Forwarded-For thô', () => {
    const [ipThrottler] = getThrottlers();
    const getTracker = ipThrottler.getTracker!;

    // Header do client tự gửi không được dùng trực tiếp (chống giả mạo IP).
    expect(
      getTracker(
        {
          headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
          ip: '10.0.0.1',
        },
        {} as never,
      ),
    ).toBe('ip:10.0.0.1');
    expect(
      getTracker({ headers: {}, ip: '10.0.0.1' }, {} as never),
    ).toBe('ip:10.0.0.1');
    expect(
      getTracker(
        { headers: {}, socket: { remoteAddress: '172.16.0.9' } },
        {} as never,
      ),
    ).toBe('ip:172.16.0.9');
    expect(getTracker({ headers: {} }, {} as never)).toBe('ip:unknown');
  });

  it('session tracker theo session_id trong body, chưa có thì fallback theo IP', () => {
    const [, sessionThrottler] = getThrottlers();
    const getTracker = sessionThrottler.getTracker!;

    expect(
      getTracker(
        {
          headers: { 'x-forwarded-for': '1.2.3.4' },
          body: { session_id: '  8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11  ' },
        },
        {} as never,
      ),
    ).toBe('session:8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11');
    expect(
      getTracker(
        { headers: {}, ip: '10.0.0.1', body: { message: 'hi' } },
        {} as never,
      ),
    ).toBe('session-ip:10.0.0.1');
    expect(
      getTracker({ headers: {}, ip: '10.0.0.1', body: {} }, {} as never),
    ).toBe('session-ip:10.0.0.1');
  });
});
