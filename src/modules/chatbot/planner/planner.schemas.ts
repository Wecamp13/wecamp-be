import { z } from 'zod';
import { CHATBOT_MAX_SUB_QUERIES } from '../chatbot.constants.js';
import { TOOL_NAMES } from '../executor/tool.types.js';

/**
 * Schema đầu ra của Planner (Groq structured output).
 *
 * Lưu ý: mọi field đều required và dùng `.nullable()` (không dùng `.optional()`)
 * để tương thích JSON Schema strict mode của Groq (mọi property phải required).
 * Field không dùng với tool đã chọn thì model điền `null` (hoặc `[]` với symptoms).
 *
 * Dùng `z.strictObject` để JSON Schema do `~standard.jsonSchema` sinh ra có
 * `additionalProperties: false` trên mọi object (kể cả object nằm trong `anyOf`
 * của field nullable) — Groq strict mode bắt buộc điều này.
 */
const NullableString = z.string().nullable();

export const PlannerArgsSchema = z.strictObject({
  name: NullableString.describe(
    'Tên phòng khám cần tìm (dùng cho search_clinics, get_clinic_details, list_clinic_services), không có thì null',
  ),
  city: NullableString.describe(
    'Thành phố người dùng nêu, giữ cách gọi của họ (vd "TP.HCM", "Hà Nội"), không có thì null',
  ),
  clinic_id: NullableString.describe(
    'UUID phòng khám nếu đã biết rõ từ lịch sử/state (get_clinic_details, list_clinic_services), không có thì null',
  ),
  clinic_name: NullableString.describe(
    'Tên phòng khám nếu người dùng nêu tên hoặc nhắc tới phòng khám ở lượt trước (get_clinic_details, list_clinic_services), không có thì null',
  ),
  keyword: NullableString.describe(
    'Từ khoá dịch vụ cho search_services (vd "tiêm phòng", "khám tổng quát", "tắm", "giá dịch vụ"), không dùng thì null',
  ),
  symptoms: z
    .array(z.string())
    .describe(
      'Mảng triệu chứng đã tách gọn khỏi câu hỏi cho recommend_clinics (vd ["nôn", "bỏ ăn"]); tool khác hoặc không có thì []',
    ),
  species: z
    .enum(['dog', 'cat', 'other', 'unknown'])
    .nullable()
    .describe(
      'Loài thú cưng nếu người dùng nói rõ: chó→dog, mèo→cat, loài khác→other; không rõ→unknown hoặc null',
    ),
});

export type PlannerArgs = z.infer<typeof PlannerArgsSchema>;

export const PlannerSubQuerySchema = z.strictObject({
  id: z.string().describe('Mã ngắn cho truy vấn con, vd "q1", "q2"'),
  tool: z.enum(TOOL_NAMES).describe('Tên tool được chọn từ danh sách cho phép'),
  args: PlannerArgsSchema,
});

export type PlannedSubQuery = z.infer<typeof PlannerSubQuerySchema>;

export const PlannerClarificationSchema = z.strictObject({
  question: z.string().describe('Câu hỏi làm rõ ngắn gọn bằng tiếng Việt'),
  missing: z
    .array(z.string())
    .describe('Các thông tin còn thiếu cần hỏi người dùng, vd ["thành phố"]'),
});

export type PlannerClarification = z.infer<typeof PlannerClarificationSchema>;

export const PlannerOutputSchema = z.strictObject({
  sub_queries: z
    .array(PlannerSubQuerySchema)
    .max(CHATBOT_MAX_SUB_QUERIES)
    .describe(
      'Các truy vấn con độc lập, mỗi truy vấn gọi đúng 1 tool; tối đa 5; rỗng nếu câu là lời chào/câu hỏi ngoài phạm vi hoặc cần hỏi làm rõ trước',
    ),
  clarification: PlannerClarificationSchema.nullable().describe(
    'Thông tin còn thiếu cần hỏi lại người dùng, hoặc null nếu đủ thông tin để gọi tool',
  ),
});

export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;
