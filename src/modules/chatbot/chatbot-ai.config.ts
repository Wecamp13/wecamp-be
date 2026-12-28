import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { ConfigService } from '@nestjs/config';
import type { AiModuleOptions } from '@nestjs/ai';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import {
  CHATBOT_DEFAULT_RATE_LIMIT_PER_MINUTE,
  PLANNER_MAX_OUTPUT_TOKENS,
} from './chatbot.constants.js';

const GROQ_DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
const GROQ_DEFAULT_FALLBACK_MODEL = 'openai/gpt-oss-20b';
const GROQ_TIMEOUT = '25s';
const GROQ_RETRY = {
  attempts: 2,
  backoff: { delay: '500ms', factor: 2, maxDelay: '4s', jitter: 'full' },
} as const;

/**
 * Cấu hình @nestjs/ai cho Groq (OpenAI-compatible):
 * - model `default`: GROQ_MODEL (mặc định openai/gpt-oss-120b) + fallback sang
 *   model `fallback` khi lỗi/timeout/429 sau retry;
 * - model `fallback`: GROQ_FALLBACK_MODEL (mặc định openai/gpt-oss-20b);
 * - timeout 25s/attempt, retry 1 lần (2 attempts) cho lỗi mạng/429/5xx.
 */
export function createChatbotAiOptions(config: ConfigService): AiModuleOptions {
  const apiKey = config.get<string>('GROQ_API_KEY')?.trim() ?? '';
  const baseURL =
    config.get<string>('GROQ_BASE_URL')?.trim() || GROQ_DEFAULT_BASE_URL;
  const primaryModel =
    config.get<string>('GROQ_MODEL')?.trim() || GROQ_DEFAULT_MODEL;
  const fallbackModel =
    config.get<string>('GROQ_FALLBACK_MODEL')?.trim() ||
    GROQ_DEFAULT_FALLBACK_MODEL;

  const groq = createOpenAICompatible({
    name: 'groq',
    baseURL,
    // Để trống key thì provider vẫn khởi tạo được (không crash app); request
    // Groq sẽ lỗi 401 → fallback rule-based / 503 thay vì sập server.
    apiKey: apiKey || 'missing-groq-api-key',
    supportsStructuredOutputs: true,
    includeUsage: true,
  });

  return {
    models: {
      default: {
        model: groq(primaryModel),
        timeout: GROQ_TIMEOUT,
        retry: GROQ_RETRY,
        maxOutputTokens: PLANNER_MAX_OUTPUT_TOKENS,
        fallback: 'fallback',
      },
      fallback: {
        model: groq(fallbackModel),
        timeout: GROQ_TIMEOUT,
        retry: GROQ_RETRY,
        maxOutputTokens: PLANNER_MAX_OUTPUT_TOKENS,
      },
    },
  };
}

/**
 * IP client lấy từ `req.ip` (Express tự xử lý `trust proxy` nếu được cấu hình)
 * và fallback socket. Không đọc trực tiếp header X-Forwarded-For để tránh bị
 * giả mạo header nhằm vượt rate limit IP.
 */
function extractClientIp(req: Record<string, any>): string {
  const ip = req.ip ?? req.socket?.remoteAddress;

  if (typeof ip === 'string' && ip.trim()) {
    return ip.trim();
  }

  return 'unknown';
}

/**
 * Rate limit 2 lớp: theo IP và theo phiên chat (session_id trong body nếu có,
 * chưa có thì dùng IP). Giới hạn chung CHATBOT_RATE_LIMIT_PER_MINUTE (mặc định 15).
 */
export function createChatbotThrottlerOptions(
  config: ConfigService,
): ThrottlerModuleOptions {
  const configured = Number(config.get('CHATBOT_RATE_LIMIT_PER_MINUTE'));
  const limit =
    Number.isFinite(configured) && configured > 0
      ? Math.trunc(configured)
      : CHATBOT_DEFAULT_RATE_LIMIT_PER_MINUTE;
  const ttl = 60_000;

  return {
    throttlers: [
      {
        name: 'ip',
        ttl,
        limit,
        getTracker: (req) => `ip:${extractClientIp(req)}`,
      },
      {
        name: 'session',
        ttl,
        limit,
        getTracker: (req) => {
          const sessionId = req.body?.session_id;

          if (typeof sessionId === 'string' && sessionId.trim()) {
            return `session:${sessionId.trim()}`;
          }

          return `session-ip:${extractClientIp(req)}`;
        },
      },
    ],
    errorMessage: 'Bạn đang gửi quá nhiều yêu cầu, vui lòng thử lại sau ít phút.',
  };
}
