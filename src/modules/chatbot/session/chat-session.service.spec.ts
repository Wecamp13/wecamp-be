import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import {
  CHATBOT_MAX_LAST_CLINICS,
  CHATBOT_MAX_STORED_MESSAGES,
  CHATBOT_SESSION_KEY_PREFIX,
  CHATBOT_SESSION_LOCK_KEY_PREFIX,
} from '../chatbot.constants.js';
import { ChatSessionService } from './chat-session.service.js';
import {
  createEmptySession,
  type ChatHistoryMessage,
  type ChatSession,
} from './session.types.js';

function createConfig(values: Record<string, string | undefined> = {}) {
  const config = {
    get: vi.fn((key: string) => values[key]),
  };

  return config as unknown as ConfigService;
}

function createRedisMock(status = 'ready') {
  const redis = {
    status,
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    eval: vi.fn(),
  };

  return redis;
}

function history(count: number): ChatHistoryMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
    content: `message-${index}`,
    at: new Date(2026, 0, 1, 0, 0, index).toISOString(),
  }));
}

function sampleSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    ...createEmptySession(),
    ...overrides,
  };
}

describe('ChatSessionService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('createSessionId trả về UUID hợp lệ và khác nhau mỗi lần', () => {
    const service = new ChatSessionService(createConfig(), null);

    const first = service.createSessionId();
    const second = service.createSessionId();

    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(second).not.toBe(first);
  });

  describe('khi Redis sẵn sàng', () => {
    it('save ghi JSON vào key chatbot:session:{id} kèm TTL lấy từ CHATBOT_HISTORY_TTL_SECONDS', async () => {
      const redis = createRedisMock();
      redis.set.mockResolvedValue('OK');
      const service = new ChatSessionService(
        createConfig({ CHATBOT_HISTORY_TTL_SECONDS: '1200' }),
        redis as never,
      );
      const session = sampleSession({
        history: history(2),
        state: {
          last_clinics: [{ id: 'c1', name: 'Sunrise Pet Clinic' }],
          last_clinic_id: 'c1',
          last_filters: { city: 'Ho Chi Minh City', species: 'cat' },
          pending_clarification: { question: 'Thành phố nào?', missing: ['city'] },
        },
      });

      await service.save('session-1', session);

      expect(redis.set).toHaveBeenCalledTimes(1);
      const [key, raw, mode, ttl] = redis.set.mock.calls[0] as [
        string,
        string,
        string,
        number,
      ];
      expect(key).toBe(`${CHATBOT_SESSION_KEY_PREFIX}session-1`);
      expect(mode).toBe('EX');
      expect(ttl).toBe(1200);
      expect(JSON.parse(raw)).toMatchObject({
        version: 1,
        history: session.history,
        state: session.state,
      });
    });

    it('dùng TTL mặc định 3600s khi cấu hình thiếu/không hợp lệ', async () => {
      const redis = createRedisMock();
      redis.set.mockResolvedValue('OK');
      const service = new ChatSessionService(
        createConfig({ CHATBOT_HISTORY_TTL_SECONDS: 'abc' }),
        redis as never,
      );

      await service.save('s', createEmptySession());

      expect(redis.set.mock.calls[0]![3]).toBe(3600);
    });

    it('save cắt lịch sử còn tối đa 40 message và luôn bắt đầu bằng user', async () => {
      const redis = createRedisMock();
      redis.set.mockResolvedValue('OK');
      const service = new ChatSessionService(createConfig(), redis as never);

      await service.save(
        's',
        sampleSession({ history: history(CHATBOT_MAX_STORED_MESSAGES + 5) }),
      );

      const raw = redis.set.mock.calls[0]![1] as string;
      const stored = JSON.parse(raw) as ChatSession;
      // 45 message cắt còn 40 bắt đầu từ assistant → bỏ message mồ côi → 39.
      expect(stored.history).toHaveLength(39);
      expect(stored.history.length).toBeLessThanOrEqual(
        CHATBOT_MAX_STORED_MESSAGES,
      );
      expect(stored.history[0]!.role).toBe('user');
      expect(stored.history.at(-1)!.content).toBe(
        `message-${CHATBOT_MAX_STORED_MESSAGES + 4}`,
      );
    });

    it('get đọc từ Redis và sanitize dữ liệu', async () => {
      const redis = createRedisMock();
      redis.get.mockResolvedValue(
        JSON.stringify({
          version: 99,
          history: [
            { role: 'user', content: 'hi', at: '2026-01-01T00:00:00.000Z' },
            { role: 'system', content: 'ignored' },
            'garbage',
          ],
          state: {
            last_clinics: [{ id: 'c1', name: 'Clinic 1' }, { id: 'c1', name: 'dup' }],
            last_clinic_id: 'c1',
            last_filters: { city: '  Hanoi  ', species: 'dragon' },
          },
        }),
      );
      const service = new ChatSessionService(createConfig(), redis as never);

      const session = await service.get('s');

      expect(redis.get).toHaveBeenCalledWith(`${CHATBOT_SESSION_KEY_PREFIX}s`);
      expect(session.version).toBe(1);
      expect(session.history).toHaveLength(1);
      expect(session.state.last_clinics).toEqual([
        { id: 'c1', name: 'Clinic 1' },
      ]);
      expect(session.state.last_filters).toEqual({
        city: 'Hanoi',
        species: null,
      });
      expect(session.state.pending_clarification).toBeNull();
    });

    it('get trả session rỗng khi chưa có hoặc JSON hỏng', async () => {
      const redis = createRedisMock();
      const service = new ChatSessionService(createConfig(), redis as never);

      redis.get.mockResolvedValueOnce(null);
      await expect(service.get('missing')).resolves.toEqual(createEmptySession());

      redis.get.mockResolvedValueOnce('{not-json');
      await expect(service.get('broken')).resolves.toEqual(createEmptySession());
    });

    it('get giới hạn last_clinics tối đa 5 khi đọc dữ liệu cũ', async () => {
      const redis = createRedisMock();
      redis.get.mockResolvedValue(
        JSON.stringify({
          history: [],
          state: {
            last_clinics: Array.from(
              { length: CHATBOT_MAX_LAST_CLINICS + 3 },
              (_, index) => ({ id: `c${index}`, name: `Clinic ${index}` }),
            ),
            last_clinic_id: 'c7',
          },
        }),
      );
      const service = new ChatSessionService(createConfig(), redis as never);

      const session = await service.get('s');

      expect(session.state.last_clinics).toHaveLength(CHATBOT_MAX_LAST_CLINICS);
      // last_clinic_id trỏ tới clinic đã bị cắt → bỏ về null.
      expect(session.state.last_clinic_id).toBeNull();
    });

    it('acquireLock dùng SET NX PX với key lock và trả token khi thành công', async () => {
      const redis = createRedisMock();
      redis.set.mockResolvedValue('OK');
      const service = new ChatSessionService(createConfig(), redis as never);

      const token = await service.acquireLock('s', 30_000);

      expect(token).toEqual(expect.any(String));
      expect(redis.set).toHaveBeenCalledWith(
        `${CHATBOT_SESSION_LOCK_KEY_PREFIX}s`,
        token,
        'PX',
        30_000,
        'NX',
      );
    });

    it('acquireLock trả null khi phiên đang bị khoá', async () => {
      const redis = createRedisMock();
      redis.set.mockResolvedValue(null);
      const service = new ChatSessionService(createConfig(), redis as never);

      await expect(service.acquireLock('s')).resolves.toBeNull();
    });

    it('releaseLock dùng Lua script so token trước khi xoá', async () => {
      const redis = createRedisMock();
      redis.eval.mockResolvedValue(1);
      const service = new ChatSessionService(createConfig(), redis as never);

      await service.releaseLock('s', 'token-1');

      expect(redis.eval).toHaveBeenCalledTimes(1);
      const [script, keysCount, key, token] = redis.eval.mock.calls[0] as [
        string,
        number,
        string,
        string,
      ];
      expect(script).toContain('redis.call("get", KEYS[1]) == ARGV[1]');
      expect(keysCount).toBe(1);
      expect(key).toBe(`${CHATBOT_SESSION_LOCK_KEY_PREFIX}s`);
      expect(token).toBe('token-1');
    });
  });

  describe('fallback bộ nhớ khi Redis chưa sẵn sàng', () => {
    it('không gọi Redis khi status khác ready; lưu/đọc/xoá trong bộ nhớ', async () => {
      const redis = createRedisMock('connecting');
      const service = new ChatSessionService(createConfig(), redis as never);
      const session = sampleSession({ history: history(2) });

      await service.save('s', session);
      const loaded = await service.get('s');
      await service.delete('s');
      const afterDelete = await service.get('s');

      expect(loaded.history).toEqual(session.history);
      expect(afterDelete).toEqual(createEmptySession());
      expect(redis.set).not.toHaveBeenCalled();
      expect(redis.get).not.toHaveBeenCalled();
      expect(redis.del).not.toHaveBeenCalled();
    });

    it('fallback sang bộ nhớ khi Redis lỗi lúc đọc/ghi', async () => {
      const redis = createRedisMock('ready');
      redis.set.mockRejectedValue(new Error('connection lost'));
      redis.get.mockRejectedValue(new Error('connection lost'));
      const service = new ChatSessionService(createConfig(), redis as never);
      const session = sampleSession({ history: history(2) });

      await service.save('s', session);
      const loaded = await service.get('s');

      expect(loaded.history).toEqual(session.history);
      expect(redis.set).toHaveBeenCalledTimes(1);
      expect(redis.get).toHaveBeenCalledTimes(1);
    });

    it('khoá trong bộ nhớ: chặn request thứ 2, sai token không nhả, hết hạn thì nhả', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const service = new ChatSessionService(createConfig(), null);

      const token1 = await service.acquireLock('s', 1_000);
      expect(token1).toEqual(expect.any(String));
      await expect(service.acquireLock('s', 1_000)).resolves.toBeNull();

      // Sai token không được nhả khoá.
      await service.releaseLock('s', 'wrong-token');
      await expect(service.acquireLock('s', 1_000)).resolves.toBeNull();

      // Đúng token → nhả khoá.
      await service.releaseLock('s', token1!);
      const token2 = await service.acquireLock('s', 1_000);
      expect(token2).toEqual(expect.any(String));
      expect(token2).not.toBe(token1);

      // Hết hạn khoá → request mới chiếm được.
      vi.advanceTimersByTime(1_001);
      const token3 = await service.acquireLock('s', 1_000);
      expect(token3).toEqual(expect.any(String));
    });

    it('session trong bộ nhớ hết hạn theo TTL', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const service = new ChatSessionService(
        createConfig({ CHATBOT_HISTORY_TTL_SECONDS: '60' }),
        null,
      );

      await service.save('s', sampleSession({ history: history(2) }));

      vi.advanceTimersByTime(59_000);
      await expect(service.get('s')).resolves.toMatchObject({
        history: history(2),
      });

      vi.advanceTimersByTime(2_000);
      await expect(service.get('s')).resolves.toEqual(createEmptySession());
    });
  });
});
