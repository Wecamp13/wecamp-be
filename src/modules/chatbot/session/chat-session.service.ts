import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  CHATBOT_DEFAULT_HISTORY_TTL_SECONDS,
  CHATBOT_MAX_STORED_MESSAGES,
  CHATBOT_SESSION_KEY_PREFIX,
  CHATBOT_SESSION_LOCK_KEY_PREFIX,
  CHATBOT_SESSION_LOCK_TTL_MS,
} from '../chatbot.constants.js';
import {
  createEmptySession,
  sanitizeSession,
  type ChatSession,
} from './session.types.js';

export const REDIS_CLIENT_TOKEN = 'REDIS_CLIENT';

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

interface MemoryLock {
  token: string;
  expiresAt: number;
}

/**
 * Lưu lịch sử + state hội thoại trong Redis (`chatbot:session:{id}`), kèm khoá
 * ngắn hạn để tránh 2 request cùng ghi đè một phiên.
 *
 * Khi Redis chưa sẵn sàng (vd. dev local chưa chạy Redis), tự động fallback
 * sang Map trong bộ nhớ tiến trình để dev/test vẫn chạy được. Production có
 * Redis sẽ dùng Redis.
 */
@Injectable()
export class ChatSessionService {
  private readonly logger = new Logger(ChatSessionService.name);
  private readonly memoryStore = new Map<string, MemoryEntry>();
  private readonly memoryLocks = new Map<string, MemoryLock>();
  private readonly ttlSeconds: number;
  private fallbackLogged = false;

  constructor(
    config: ConfigService,
    @Optional()
    @Inject(REDIS_CLIENT_TOKEN)
    private readonly redis?: Redis | null,
  ) {
    const configuredTtl = Number(config.get('CHATBOT_HISTORY_TTL_SECONDS'));
    this.ttlSeconds =
      Number.isFinite(configuredTtl) && configuredTtl > 0
        ? Math.trunc(configuredTtl)
        : CHATBOT_DEFAULT_HISTORY_TTL_SECONDS;
  }

  createSessionId(): string {
    return randomUUID();
  }

  async get(sessionId: string): Promise<ChatSession> {
    const key = this.sessionKey(sessionId);
    const raw = await this.readValue(key);

    if (!raw) {
      return createEmptySession();
    }

    try {
      return sanitizeSession(JSON.parse(raw));
    } catch {
      return createEmptySession();
    }
  }

  async save(sessionId: string, session: ChatSession): Promise<void> {
    const normalized = sanitizeSession(session);
    const trimmed: ChatSession = {
      ...normalized,
      history: normalized.history.slice(-CHATBOT_MAX_STORED_MESSAGES),
    };

    while (trimmed.history.length > 0 && trimmed.history[0].role !== 'user') {
      trimmed.history.shift();
    }

    await this.writeValue(
      this.sessionKey(sessionId),
      JSON.stringify(trimmed),
      this.ttlSeconds,
    );
  }

  async delete(sessionId: string): Promise<void> {
    const key = this.sessionKey(sessionId);
    this.memoryStore.delete(key);

    if (this.canUseRedis()) {
      try {
        await this.redis!.del(key);
        return;
      } catch (error) {
        this.logFallback(error);
      }
    }
  }

  /**
   * Giành khoá cho phiên. Trả về token nếu thành công, `null` nếu phiên đang
   * được xử lý bởi request khác.
   */
  async acquireLock(
    sessionId: string,
    ttlMs: number = CHATBOT_SESSION_LOCK_TTL_MS,
  ): Promise<string | null> {
    const key = this.lockKey(sessionId);
    const token = randomUUID();

    if (this.canUseRedis()) {
      try {
        const result = await this.redis!.set(key, token, 'PX', ttlMs, 'NX');
        return result === 'OK' ? token : null;
      } catch (error) {
        this.logFallback(error);
      }
    }

    return this.acquireMemoryLock(key, token, ttlMs);
  }

  async releaseLock(sessionId: string, token: string): Promise<void> {
    const key = this.lockKey(sessionId);

    if (this.canUseRedis()) {
      try {
        await this.redis!.eval(RELEASE_LOCK_SCRIPT, 1, key, token);
        return;
      } catch (error) {
        this.logFallback(error);
      }
    }

    const current = this.memoryLocks.get(key);

    if (current && current.token === token) {
      this.memoryLocks.delete(key);
    }
  }

  private sessionKey(sessionId: string): string {
    return `${CHATBOT_SESSION_KEY_PREFIX}${sessionId}`;
  }

  private lockKey(sessionId: string): string {
    return `${CHATBOT_SESSION_LOCK_KEY_PREFIX}${sessionId}`;
  }

  private canUseRedis(): boolean {
    return this.redis !== null && this.redis !== undefined && this.redis.status === 'ready';
  }

  private async readValue(key: string): Promise<string | null> {
    if (this.canUseRedis()) {
      try {
        const value = await this.redis!.get(key);
        return value ?? null;
      } catch (error) {
        this.logFallback(error);
      }
    }

    const entry = this.memoryStore.get(key);

    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= Date.now()) {
      this.memoryStore.delete(key);
      return null;
    }

    return entry.value;
  }

  private async writeValue(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<void> {
    if (this.canUseRedis()) {
      try {
        await this.redis!.set(key, value, 'EX', ttlSeconds);
        return;
      } catch (error) {
        this.logFallback(error);
      }
    }

    this.memoryStore.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  private acquireMemoryLock(
    key: string,
    token: string,
    ttlMs: number,
  ): string | null {
    const now = Date.now();
    const current = this.memoryLocks.get(key);

    if (current && current.expiresAt > now) {
      return null;
    }

    this.memoryLocks.set(key, { token, expiresAt: now + ttlMs });
    return token;
  }

  private logFallback(error?: unknown): void {
    if (this.fallbackLogged) {
      return;
    }

    this.fallbackLogged = true;
    const detail = error instanceof Error ? `: ${error.message}` : '';
    this.logger.warn(
      `Redis chưa sẵn sàng, dùng bộ nhớ tạm trong tiến trình cho phiên chat${detail}`,
    );
  }
}
