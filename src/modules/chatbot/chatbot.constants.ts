/**
 * Hằng số & thông điệp dùng chung của module chatbot.
 */

// Session / history
export const CHATBOT_SESSION_VERSION = 1;
export const CHATBOT_SESSION_KEY_PREFIX = 'chatbot:session:';
export const CHATBOT_SESSION_LOCK_KEY_PREFIX = 'chatbot:session-lock:';
export const CHATBOT_DEFAULT_HISTORY_TTL_SECONDS = 3600;
export const CHATBOT_MAX_STORED_TURNS = 20;
export const CHATBOT_MAX_STORED_MESSAGES = CHATBOT_MAX_STORED_TURNS * 2;
export const CHATBOT_SESSION_LOCK_TTL_MS = 30_000;
export const CHATBOT_MAX_LAST_CLINICS = 5;

// Cửa sổ lịch sử gửi cho từng bước
export const PLANNER_HISTORY_MAX_MESSAGES = 8;
export const PLANNER_HISTORY_MAX_TOKENS = 900;
export const SYNTHESIZER_HISTORY_MAX_MESSAGES = 6;
export const SYNTHESIZER_HISTORY_MAX_TOKENS = 700;

// Planner / executor / synthesizer
export const CHATBOT_MAX_SUB_QUERIES = 5;
export const TOOL_EXECUTION_TIMEOUT_MS = 5_000;
export const TOOL_EXECUTION_CONCURRENCY = 3;
export const PLAN_MAX_REPAIR_ATTEMPTS = 1;
export const PLANNER_MAX_OUTPUT_TOKENS = 900;
export const SYNTHESIZER_MAX_OUTPUT_TOKENS = 800;
export const PLANNER_MODEL = 'default';
export const SYNTHESIZER_MODEL = 'default';

// Rút gọn dữ liệu gửi cho Synthesizer
export const SYNTHESIS_MAX_CLINICS = 5;
export const SYNTHESIS_MAX_SERVICE_ITEMS = 10;

// Giới hạn đầu vào
export const CHAT_MESSAGE_MIN_LENGTH = 1;
export const CHAT_MESSAGE_MAX_LENGTH = 1000;

// Rate limit mặc định (request / phút / IP và / session)
export const CHATBOT_DEFAULT_RATE_LIMIT_PER_MINUTE = 15;

// Thông điệp trả người dùng (tiếng Việt)
export const CHATBOT_MESSAGES = {
  disabled: 'Trợ lý ảo tạm thời chưa được bật.',
  busy: 'Phiên chat đang xử lý một yêu cầu khác, vui lòng thử lại sau ít giây.',
  unavailable:
    'Trợ lý ảo tạm thời không khả dụng, vui lòng thử lại sau ít phút.',
  invalidSessionId: 'session_id phải là một UUID hợp lệ.',
  emptyMessage: 'Tin nhắn không được để trống.',
  messageTooLong: `Tin nhắn tối đa ${CHAT_MESSAGE_MAX_LENGTH} ký tự.`,
  internalError: 'Không thể xử lý yêu cầu lúc này, vui lòng thử lại sau.',
} as const;
