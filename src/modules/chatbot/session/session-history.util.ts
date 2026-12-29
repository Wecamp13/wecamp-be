import { CHATBOT_MAX_STORED_MESSAGES } from '../chatbot.constants.js';
import { estimateTokens } from '../utils/text-normalize.util.js';
import type { ChatHistoryMessage } from './session.types.js';

/**
 * Thêm một lượt (user + assistant) vào lịch sử và cắt bớt các lượt cũ nhất để
 * chỉ giữ tối đa CHATBOT_MAX_STORED_MESSAGES message. Luôn bắt đầu bằng user
 * và luôn đủ cặp user/assistant.
 */
export function appendHistoryTurn(
  history: readonly ChatHistoryMessage[],
  userContent: string,
  assistantContent: string,
  at: Date = new Date(),
): ChatHistoryMessage[] {
  const timestamp = at.toISOString();
  const next: ChatHistoryMessage[] = [
    ...history,
    { role: 'user', content: userContent, at: timestamp },
    { role: 'assistant', content: assistantContent, at: timestamp },
  ];

  while (next.length > CHATBOT_MAX_STORED_MESSAGES) {
    next.shift();
  }

  // Bỏ message mồ côi ở đầu để cửa sổ luôn bắt đầu bằng câu hỏi người dùng.
  while (next.length > 0 && next[0].role !== 'user') {
    next.shift();
  }

  return next;
}

/**
 * Chọn cửa sổ lịch sử gần nhất để gửi cho LLM:
 * - tối đa `maxMessages` message và `maxTokens` token ước lượng;
 * - lấy nguyên cặp user+assistant từ cuối lên, không cắt giữa cặp;
 * - kết quả luôn bắt đầu bằng message của user.
 */
export function selectHistoryWindow(
  history: readonly ChatHistoryMessage[],
  maxMessages: number,
  maxTokens: number,
): ChatHistoryMessage[] {
  if (maxMessages <= 0 || maxTokens <= 0) {
    return [];
  }

  const selected: ChatHistoryMessage[] = [];
  let tokens = 0;
  let index = history.length - 1;

  while (index >= 0 && selected.length < maxMessages) {
    const last = history[index];

    if (last.role === 'assistant' && index - 1 >= 0 && history[index - 1].role === 'user') {
      if (selected.length + 2 > maxMessages) {
        break;
      }

      const userMessage = history[index - 1];
      const turnTokens =
        estimateTokens(userMessage.content) + estimateTokens(last.content);

      if (tokens + turnTokens > maxTokens) {
        break;
      }

      selected.unshift(userMessage, last);
      tokens += turnTokens;
      index -= 2;
      continue;
    }

    // Message user lẻ cuối cùng (nếu có) chỉ được lấy khi chưa có gì.
    if (last.role === 'user' && selected.length === 0) {
      const messageTokens = estimateTokens(last.content);

      if (messageTokens <= maxTokens) {
        selected.unshift(last);
      }
    }

    break;
  }

  while (selected.length > 0 && selected[0].role !== 'user') {
    selected.shift();
  }

  return selected;
}
