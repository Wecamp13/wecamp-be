import type { z } from 'zod';
import type { ChatSessionState } from '../session/session.types.js';
import type { ChatLanguage } from '../utils/language.util.js';

export const TOOL_NAMES = [
  'search_clinics',
  'get_clinic_details',
  'list_clinic_services',
  'search_services',
  'recommend_clinics',
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export interface ToolContext {
  sessionId: string;
  state: ChatSessionState;
  /** Ngôn ngữ chat hiện tại để tool sinh kết quả/thông báo cùng ngôn ngữ. */
  language?: ChatLanguage;
}

/**
 * Kết quả chuẩn của mọi tool. Tool tự bắt lỗi nghiệp vụ và trả `ok: false` kèm
 * thông điệp an toàn (không lộ stack/chi tiết DB) để Synthesizer trả lời thật.
 */
export interface ToolResult<T = unknown> {
  ok: boolean;
  tool: ToolName;
  data: T | null;
  error: string | null;
}

export interface ChatbotTool<Args = any, Data = unknown> {
  readonly name: ToolName;
  /** Mô tả tiếng Việt gửi cho Planner để chọn tool. */
  readonly description: string;
  readonly argsSchema: z.ZodType<Args>;
  execute(args: Args, context: ToolContext): Promise<ToolResult<Data>>;
}

export type AnyChatbotTool = ChatbotTool<any, any>;

export function okResult<T>(tool: ToolName, data: T): ToolResult<T> {
  return { ok: true, tool, data, error: null };
}

export function failResult(tool: ToolName, error: string): ToolResult<never> {
  return { ok: false, tool, data: null, error };
}
