# Chatbot gợi ý phòng khám thú y — thiết kế & vận hành

Tài liệu này mô tả bản triển khai backend của trợ lý ảo phòng khám thú y
(`POST /api/chatbot/chat`) trong `wecamp-be`: kiến trúc, contract API, tool,
planner/synthesizer, session Redis, cấu hình và các điểm cần lưu ý.

## 1. Phạm vi & nguyên tắc

- Chỉ đọc dữ liệu hiện có của `clinics` và `clinic_services`. Riêng
  `clinic_services` có thêm cột tùy chọn `symptoms` (text, nullable) để phòng
  khám khai báo triệu chứng phù hợp của dịch vụ; không thêm bảng ontology hay
  sửa dữ liệu phòng khám/dịch vụ khi chạy chatbot.
- Không dùng ontology/từ điển triệu chứng hay trang “Kiến thức chatbot”.
  Gợi ý/tìm kiếm so khớp trực tiếp từ khoá/triệu chứng với tên + mô tả của
  phòng khám và tên + mô tả + `symptoms` của dịch vụ hiện có.
- Phase A (ontology do ADMIN quản trị) và Phase B (geolocation/khoảng cách)
  đều không triển khai theo quyết định người dùng.
- Planner (Groq) tách câu hỏi thành các sub-query; mỗi sub-query chọn đúng 1
  tool; mỗi tool inject và gọi service riêng; Executor kiểm tra allowlist +
  Zod rồi chạy song song có giới hạn; Synthesizer (Groq) viết câu trả lời từ
  dữ liệu tool + state.
- Không dùng fake/mock model khi chạy thật. Unit test mock `AiService`, không
  gọi mạng.
- Ngôn ngữ người dùng: tiếng Việt (có dấu/không dấu) và tiếng Anh cơ bản.

## 2. Luồng xử lý

```
POST /api/chatbot/chat  (@Public, ThrottlerGuard theo IP + session)
  └─ ChatbotService.chat
       ├─ kiểm tra CHATBOT_ENABLED
       ├─ session_id = DTO gửi lên hoặc sinh UUID mới
       ├─ ChatSessionService.acquireLock (Redis SET NX PX 30s; bận → 409)
       ├─ ChatSessionService.get(session_id)
       ├─ PlannerService.plan (Groq generateObject + Zod)
       │    ├─ output sai schema → gọi Groq sửa 1 lần (kèm lỗi validate + output cũ ≤ 2000 ký tự)
       │    └─ vẫn lỗi / model lỗi / timeout / 429 → rule-based fallback, degraded = true
       ├─ (nếu clarification: bỏ sub_queries, không gọi Executor)
       ├─ QueryExecutorService.execute (mỗi sub-query → 1 tool)
       ├─ buildRecommendationCards từ kết quả `recommend_clinics`
       ├─ SynthesizerService.synthesize (Groq generateText)
       │    ├─ lỗi + có clarification → reply = clarification.question (degraded = true)
       │    └─ lỗi + không clarification → 503 thân thiện (không lưu phiên)
       ├─ cập nhật history + state → ChatSessionService.save (TTL trượt 3600s)
       └─ releaseLock (Lua: chỉ xoá nếu đúng token) trong `finally`
```

Module: `src/modules/chatbot/` (khai báo trong `ChatbotModule`, import ở
`AppModule`). `ClinicServicesModule` export `ClinicServicesService`;
`ClinicsModule` export `ClinicsService`.

## 3. API contract

`POST /api/chatbot/chat` — `@Public()`, HTTP 200, rate limit `ThrottlerGuard`.

Request (`ChatRequestDto`):

```json
{ "session_id": "uuid (tuỳ chọn)", "message": "string 1–1000 ký tự, được trim" }
```

- `session_id`: `@IsOptional() @IsUUID()`. Không gửi → server sinh UUID.
- `message`: `@Transform(trim)` → `@IsString()` → `@Length(1, 1000)`.

Response (`ChatResponseDto`, được `TransformInterceptor` bọc thành
`{ code, message: "Success", data }`):

```json
{
  "session_id": "uuid",
  "reply": "Câu trả lời tiếng Việt từ Synthesizer",
  "recommendations": [
    {
      "clinic": {
        "id": "uuid", "name": "...", "description": "hoặc null",
        "address": "...", "city": "...", "phone": "...", "email": "...", "logo_url": "..."
      },
      "services": [
        { "id": "uuid", "name": "...", "description": "hoặc null", "symptoms": "hoặc null", "price": "200000.00", "duration_minutes": 30 }
      ],
      "reasons": ["Có dịch vụ ... phù hợp ..."],
      "score": 6,
      "matched_on": "symptom | general_checkup"
    }
  ],
  "meta": { "tools_used": ["recommend_clinics"], "degraded": false }
}
```

- `recommendations` chỉ được dựng từ kết quả `recommend_clinics` thành công;
  trùng `clinic.id` giữ card đầu tiên; các tool khác chỉ đóng góp vào `reply`.
- `meta.degraded = true` khi Planner fallback rule-based, hoặc có tool lỗi,
  hoặc Synthesizer lỗi nhưng đã có clarification thay thế.
- Lỗi: `400` validate input; `409` phiên đang xử lý request khác; `429` vượt
  rate limit (message tiếng Việt từ `errorMessage`); `503` chatbot tắt
  (`CHATBOT_ENABLED=false`) hoặc Synthesizer không khả dụng.

Swagger: `@ApiTags('Chatbot')`, DTO request/response có `@ApiProperty`; các
response lỗi 400/409/429/503 được mô tả trên handler.

## 4. Tool & mapping service

| Tool | Args (Zod) | Service gọi | Ghi chú |
| --- | --- | --- | --- |
| `search_clinics` | `name?, city?` | `ClinicsService.findAll` (limit `-1`, active + chưa xoá) | lọc city bằng alias bỏ dấu, trả tối đa 10 item + `total`, `available_cities`, `filters` |
| `get_clinic_details` | `clinic_id?, clinic_name?` | `ClinicsService.findOne(id)` hoặc resolve theo tên qua `findAll` | tên khớp chính xác (bỏ dấu/hoa thường) được ưu tiên, sau đó `includes`, cuối cùng item đầu |
| `list_clinic_services` | `clinic_id?, clinic_name?` | `ClinicServicesService.findActiveByClinic(clinicId, { page: 1, limit: 100 })` | chỉ service active, tối đa 100; kèm mô tả, `symptoms` (nếu có), giá trả dạng `number` (DTO `findActiveByClinic`) |
| `search_services` | `keyword`, `city?` | `ClinicServicesService.searchActiveServices` (mới) | so khớp trực tiếp từ khoá với tên/mô tả/`symptoms` dịch vụ + tên/mô tả phòng khám (bỏ dấu); tối đa 20; kèm `symptoms`; giá giữ nguyên string từ DB |
| `recommend_clinics` | `symptoms: string[]`, `city?`, `species?` | `ClinicRecommendationService.recommend` (mới) | so khớp trực tiếp theo tên + mô tả clinic và tên + mô tả + `symptoms` service; top 3 (tối đa 5); kèm `symptoms` trong service trả về; giá giữ nguyên string |

Tool result chuẩn: `{ ok, tool, data: object | null, error: string | null }`.
Lỗi tool luôn trả message tiếng Việt an toàn (không stack trace); tool không
tự throw ra ngoài.

### 4.1 `ClinicServicesService.searchActiveServices`

- Query repository `find` với `is_active = true`, `deleted_at IS NULL` cho cả
  service và clinic, `relations: { clinic: true }`, `order: { name: 'ASC', id: 'ASC' }`.
- So khớp trực tiếp `keyword` với tên/mô tả/`symptoms` service và tên/mô tả
  phòng khám (`textMatchesQuery`: chuẩn hoá bỏ dấu/hoa thường, ưu tiên khớp
  nguyên cụm, sau đó token có nghĩa; không alias/ontology). Không dịch từ khoá
  giữa Việt và Anh: chỉ khớp từ thực sự có trong tên/mô tả/`symptoms` dữ liệu.
  Item khớp ở tên xếp trước khớp ở mô tả/`symptoms` dịch vụ, rồi mới đến mô tả
  phòng khám; lọc city bằng alias thành phố bỏ dấu (`TP.HCM` ↔
  `Ho Chi Minh City`, `Hà Nội` ↔ `Ha Noi`).
- **Từ khoá generic** (`dịch vụ`, `bảng giá`, `danh sách dịch vụ`, `menu`,
  `services`, `all`, `giá`, `chi phí`...) được hiểu là "liệt kê toàn bộ dịch
  vụ active" (có lọc city nếu có) thay vì tìm chuỗi con — vì `dịch vụ` không
  khớp tên/mô tả tiếng Anh của dữ liệu hiện có.
- `limit` mặc định 20, tối đa 50; `keyword` rỗng trả `[]` không query.

### 4.2 `ClinicRecommendationService` — so khớp mô tả + triệu chứng trực tiếp

- Chuẩn hoá text: lowercase, bỏ dấu NFD + `đ → d`, gộp khoảng trắng.
- Không có bảng/từ điển triệu chứng. Mỗi triệu chứng/từ khoá người dùng được
  so khớp trực tiếp với:
  - văn bản `clinic.name + clinic.description` (mô tả phòng khám),
  - văn bản `service.name + service.description + service.symptoms` (tên, mô tả
    và triệu chứng phù hợp do phòng khám khai báo cho dịch vụ).
- Quy tắc so khớp (`utils/description-match.util.ts`):
  - Ưu tiên khớp nguyên cụm sau chuẩn hoá bỏ dấu (ví dụ `tiêm phòng` khớp
    `tiem phong`).
  - Nếu không khớp cụm, khớp theo token có nghĩa ≥ 2 ký tự; bỏ hư từ/từ chỉ
    loài/từ chỉ ý định; chấp nhận tiền tố token ≥ 4 ký tự để xử lý số nhiều
    tiếng Anh đơn giản (`vaccination` ↔ `vaccinations`).
  - Không dịch nghĩa/alias Việt–Anh: từ khoá phải xuất hiện (gần đúng) trong
    tên, mô tả hoặc `symptoms` của dữ liệu.
- Scoring thuần trên dữ liệu:
  - +3 cho mỗi triệu chứng/từ khoá khớp mô tả clinic hoặc ít nhất một dịch vụ
    của clinic đó (chỉ cộng một lần cho mỗi từ khoá mỗi clinic);
  - +1 cho mỗi dịch vụ khác nhau được khớp bởi các từ khoá;
  - +2 nếu `clinic.city` khớp thành phố người dùng (so bỏ dấu).
- Không trừ/cộng theo loài vì DB không có dữ liệu phân loại loài; nếu người
  dùng nêu `species` (dog/cat/other/unknown) trả `species_note` giải thích.
- Không có clinic nào khớp mô tả/`symptoms` chuyên biệt → fallback clinic có
  dịch vụ khám tổng quát/tư vấn (nhận diện bằng danh sách cụm cố định trong
  code, không phải ontology) với `matched_on: 'general_checkup'`.
- City không có clinic → `matches: []`, `available_cities`,
  `clinics_without_city`.
- Emergency term (danh sách cố định trong code) → `emergency: true`,
  `emergency_terms`, `emergency_advice`.
- Luôn kèm `available_cities`, `available_services`, `unmatched_symptoms`
  (triệu chứng không khớp mô tả clinic/tên-mô tả-`symptoms` dịch vụ active
  nào), `total_matched`.
- Chỉ đọc record `is_active = true`, `deleted_at IS NULL` (cả clinic/service).

## 5. Planner

- Gọi `AiService.generateObject` (`model: 'default'`, `schemaName: 'ChatbotPlan'`,
  `temperature: 0.1`, `maxOutputTokens: 900`, `label: 'chatbot-planner'`).
- Instructions + tool catalog lấy động từ `ToolRegistry`; prompt gồm state
  JSON, lịch sử ≤ 8 message / ≤ 900 token ước tính, câu hỏi mới.
- **Schema thực tế (khác PLAN.md):** `PlannerOutputSchema` dùng object `args`
  phẳng với **tất cả field đều bắt buộc và nullable**:
  `{ name, city, clinic_id, clinic_name, keyword, symptoms, species }` thay vì
  Zod discriminated union theo tool. Lý do: `@ai-sdk/openai-compatible` mặc
  định `strictJsonSchema = true`; Groq strict mode yêu cầu mọi field có trong
  `required` và `additionalProperties: false`, không hỗ trợ union/optional
  linh hoạt. Planner vẫn chọn 1 `tool` trong enum 5 tên; Executor validate lại
  args theo schema riêng của từng tool nên field thừa bị loại bỏ.
- Vì `@nestjs/ai` lấy JSON Schema trực tiếp qua `~standard.jsonSchema` của Zod
  (không tự thêm `additionalProperties: false` như `zodSchema` của AI SDK), mọi
  object của Planner dùng `z.strictObject(...)` — kể cả
  `PlannerClarificationSchema` nằm trong `anyOf` của field nullable — để Groq
  không trả 400 `invalid JSON schema`.
- Validate lại bằng `PlannerOutputSchema.safeParse`; sai → `AiOutputError` →
  gọi Groq sửa **tối đa 1 lần** kèm lỗi validate + output cũ (≤ 2000 ký tự).
- Vẫn lỗi (hoặc lỗi model/timeout/429 không phải output) → rule-based fallback
  (`planWithRules`, không dùng ontology): nhận diện thành phố, tên clinic
  trong state, mô tả bệnh đơn giản (cấp cứu, cụm “bị …”, tín hiệu bệnh) để
  chuyển nguyên câu đã bỏ thành phố làm `symptoms` cho tool so khớp mô tả, từ
  khoá dịch vụ/giá, đại từ tham chiếu (`phòng đó`, `phòng đầu tiên`...), kế
  thừa `last_filters`; trả `degraded: true`. Rule fallback không tự đặt câu hỏi
  clarification. Tool `search_services` nhận `keyword` trực tiếp; Planner
  instructions gợi ý dùng cụm ngắn có khả năng xuất hiện trong tên/mô tả dịch
  vụ (có thể tiếng Anh phổ biến) thay vì alias cố định.
- Có `clarification.question` → bỏ `sub_queries`; `missing` được chuẩn hoá.
- Chuẩn hoá id sub-query (rỗng/trùng) và giới hạn tối đa 5.

## 6. Executor & ToolRegistry

- `ToolRegistry` map `ToolName` → tool; thiếu tool khai báo sẽ throw khi khởi
  tạo module.
- `QueryExecutorService.execute(subQueries, ctx)`:
  - Cắt tối đa 5 sub-query; tool không có trong allowlist/registry → bỏ qua
    (log cảnh báo, không chạy).
  - Khử trùng theo `tool + stable JSON args`; giữ thứ tự xuất hiện.
  - Validate args bằng `tool.argsSchema.safeParse`; sai → tool result lỗi
    `Tham số không hợp lệ...`, không gọi tool.
  - Chạy song song tối đa 3 tool (`TOOL_EXECUTION_CONCURRENCY`); timeout mỗi
    tool 5 giây (`TOOL_EXECUTION_TIMEOUT_MS`) → result lỗi "quá thời gian".
  - Tool throw → bắt và trả result lỗi chung, các tool khác không bị ảnh hưởng.
  - Trả `{ results: [{ subQueryId, tool, args (đã parse), result }], toolsUsed,
    hadErrors }`.

## 7. Synthesizer

- `AiService.generateText` (`model: 'default'`, `temperature: 0.2`,
  `maxOutputTokens: 800`, `label: 'chatbot-synthesizer'`).
- Instructions: chỉ dùng dữ liệu tool + state, không bịa clinic/giá/địa chỉ,
  không chẩn đoán/kê đơn, cảnh báo cấp cứu khi `emergency`, nói thật khi không
  có dữ liệu (gợi ý `available_cities`/`available_services`), không nhắc
  tool/JSON/prompt nội bộ, hỏi lại theo clarification nếu có.
- Prompt gồm history ≤ 6 message / ≤ 700 token, state JSON, clarification,
  `toolResults` đã rút gọn: tối đa 3 match/kết quả gợi ý, 5 clinic cho
  `search_clinics`, **tổng 10 service item** chia sẻ budget giữa các tool,
  kết quả lỗi chỉ còn `{ tool, ok:false, error }`. Có ghi chú nội bộ khi
  `degraded = true`.
- Giá trong `toolResults` gửi Synthesizer được định dạng sẵn VND dễ đọc
  (`200.000 ₫`) thay vì giá thô từ DB (`200000.00`); card FE cũng định dạng
  VND bằng `formatClinicServicePrice`.
- Instructions yêu cầu Markdown chuẩn, nhất quán: `**in đậm**`, danh sách
  `- `, tối đa 2 cấp, tiêu đề `### ` khi cần, không bảng/HTML/code block/
  đường kẻ ngang/emoji trang trí. Khi `recommend_clinics` có matches, phần chữ
  chỉ tóm tắt ngắn gọn (vì FE hiển thị card chi tiết bên dưới) và không liệt
  kê lại toàn bộ clinic/dịch vụ/giá.
- Sau khi gọi model, `normalizeAssistantMarkdown` bỏ code fence bọc ngoài,
  đổi bullet lạ (`•`, `●`, `*`, `+`...) về `- `, bỏ khoảng trắng cuối dòng và
  gộp dòng trống. Reply rỗng sau chuẩn hoá hoặc lỗi model → xử lý ở
  `ChatbotService` (clarification fallback hoặc 503 thân thiện).
- FE render `reply` bằng `react-markdown` + `remark-gfm` + `remark-breaks` với
  style gọn cho bubble chat; link mở tab mới, không render HTML thô.

## 8. Session, history & state

- Redis key `chatbot:session:{sessionId}`, JSON:
  `{ version: 1, history: [{ role: 'user'|'assistant', content, at }], state: { last_clinics: [{id,name}] (≤5), last_clinic_id, last_filters: { city, species }, pending_clarification } }`.
- TTL `CHATBOT_HISTORY_TTL_SECONDS` (mặc định 3600s), làm mới mỗi lần `save`.
- History lưu tối đa 20 lượt = 40 message gần nhất; cắt cũ nhất và luôn bảo
  đảm message đầu là `user` (bỏ cặp bị cắt giữa chừng).
- **Không** lưu raw tool result; chỉ reply cuối + state tóm tắt.
- Window gửi Planner: 8 message / 900 token ước tính; Synthesizer: 6 message /
  700 token. Token ước tính `ceil(length / 3)`.
- Cập nhật state sau mỗi lượt (`updateSessionState`):
  - Clinic mới từ `recommend_clinics` (theo match), `search_services`,
    `search_clinics`, `get_clinic_details`, `list_clinic_services` được đưa
    lên đầu `last_clinics`, khử trùng theo id, giữ tối đa 5.
  - `last_clinic_id` = id clinic mới đầu tiên; nếu không có clinic mới thì
    giữ id cũ khi vẫn còn trong `last_clinics`, ngược lại `null`.
  - `last_filters` chỉ cập nhật khi args có `city` khác rỗng hoặc `species`
    khác `unknown`/null; nếu không giữ nguyên.
  - `pending_clarification` = clarification hiện tại hoặc `null` khi lượt này
    xử lý xong.
- Lock: `SET chatbot:session-lock:{id} <token> PX 30000 NX`; busy → 409.
  Nhả lock bằng Lua script so token; luôn nhả trong `finally`.
- **Fallback dev**: khi `REDIS_CLIENT` không ở trạng thái `ready` hoặc lỗi
  Redis lúc đọc/ghi, `ChatSessionService` dùng Map trong bộ nhớ (cùng TTL /
  lock logic, log cảnh báo một lần). Production cần Redis thật để dùng chung
  giữa các instance và giữ session qua restart.

## 9. Rate limit

- `@nestjs/throttler` v6, `ThrottlerGuard` gắn ở controller, 2 throttler cùng
  TTL 60s / limit `CHATBOT_RATE_LIMIT_PER_MINUTE` (mặc định 15):
  - `ip`: tracker `ip:{req.ip ?? socket.remoteAddress}`.
  - `session`: `session:{session_id trim}` nếu body có, ngược lại `session-ip:{ip}`.
- Tracker lấy `req.ip` (không đọc thô `X-Forwarded-For`) để tránh giả mạo
  header vượt limit. Khi deploy sau reverse proxy cần cấu hình Express
  `trust proxy` phù hợp (hiện `main.ts` chưa bật).
- Vượt limit → 429 với `errorMessage` tiếng Việt.

## 10. Cấu hình môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `GROQ_API_KEY` | (trống) | API key Groq thật; trống → provider vẫn khởi tạo, request Groq 401 → Planner fallback rule + Synthesizer 503 |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | model chính (`default`) |
| `GROQ_FALLBACK_MODEL` | `openai/gpt-oss-20b` | model fallback của `@nestjs/ai` |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | tuỳ chọn, ghi đè base URL OpenAI-compatible |
| `CHATBOT_ENABLED` | `true` | `false`/`0`/`off`/`no` → 503 disabled |
| `CHATBOT_HISTORY_TTL_SECONDS` | `3600` | TTL phiên Redis/bộ nhớ |
| `CHATBOT_RATE_LIMIT_PER_MINUTE` | `15` | limit mỗi throttler/phút (giá trị ≤0/không hợp lệ → 15) |

`AiModule.forRootAsync` dùng `createOpenAICompatible({ baseURL: GROQ_BASE_URL || 'https://api.groq.com/openai/v1', supportsStructuredOutputs: true })`:
- model `default`: `groq(primary)`, timeout `25s`, retry `{ attempts: 2, backoff: 500ms → 4s }`,
  `fallback: 'fallback'`, `maxOutputTokens: 900`;
- model `fallback`: `groq(fallbackModel)`, timeout/retry tương tự.

## 11. Logging

- `ChatbotService` log info mỗi request: `session`, số sub-query, `tools`,
  số result/card, `plan/exec/synth/total` ms, `degraded` — **không log nội
  dung tin nhắn** hay khóa API.
- `PlannerService` (debug): token vào/ra, số sub-query, có clarification.
- `SynthesizerService` (debug): token vào/ra.
- Lỗi/warning: Planner fallback/repair, lỗi Synthesizer, lỗi nhả lock, tool
  args không hợp lệ. Không log `GROQ_API_KEY`.

## 12. Kiểm thử & smoke test

Unit test (Vitest): `pnpm exec vitest run src/modules/chatbot src/modules/clinic-services`.
Bao phủ: chuẩn hoá text/city, so khớp mô tả trực tiếp (`textMatchesQuery`,
emergency, khám tổng quát), recommendation scoring/fallback/emergency theo mô
tả, `searchActiveServices` theo tên/mô tả dịch vụ + mô tả phòng khám, 5 tool,
executor (allowlist/dedupe/validate/concurrency/timeout/cô lập lỗi), rule
planner, planner repair/fallback, synthesizer prompt/service, session Redis +
bộ nhớ + lock, state, chatbot service, controller (validate, envelope, 409,
rate limit IP + session), config AI/throttler.

Smoke test thật (cần `GROQ_API_KEY` trong `.env` và server đang chạy):

```bash
pnpm start:dev            # hoặc PORT=3001 pnpm start:dev
node scripts/chatbot-smoke.mjs http://localhost:3001
```

Script gửi 8 lượt nối tiếp trong cùng session (triệu chứng + thành phố, giá
dịch vụ tại clinic cụ thể, follow-up "phòng đầu tiên", Hà Nội không có dữ
liệu, cấp cứu co giật, câu ngoài phạm vi, tiếng Việt không dấu, tiếng Anh),
kiểm tra envelope/shape/session/tool/degraded, cảnh báo nếu reply thiếu nội
dung kỳ vọng và in latency phía client. Token usage xem ở log debug server.

## 13. Khác biệt / quyết định so với PLAN.md

1. Planner args phẳng tất-cả-required-nullable thay vì discriminated union
   (lý do strict JSON schema của Groq — xem mục 5).
2. `searchActiveServices` xử lý từ khoá generic là liệt kê toàn bộ dịch vụ
   active (xem mục 4.1).
3. `CHATBOT_RATE_LIMIT_PER_MINUTE` áp cho cả 2 throttler (`ip` và `session`)
   cùng giới hạn; IP tracker dùng `req.ip`, cần `trust proxy` khi sau proxy.
4. `meta.tools_used`/`meta.degraded`; `meta.degraded` cũng = true khi
   Synthesizer lỗi nhưng có clarification thay thế.
5. `recommendations` card có thêm `matched_on` (và giữ `score`, `reasons`)
   như contract; giá trong card là string gốc từ DB.
6. Chưa có `DELETE /api/chatbot/sessions/:id` (phase nâng cấp trong plan).
7. Frontend widget (`wecamp-fe`, `features/chatbot/`) render Markdown từ
   `reply` và mount ở `app/layout.tsx` để hiển thị trên mọi trang.
8. Phase A (ontology triệu chứng do ADMIN quản trị: 2 bảng, migration, seeder,
   API `/api/chatbot/ontology`, trang `/admin/chatbot-knowledge`) đã được triển
   khai rồi **bỏ hoàn toàn** theo quyết định người dùng: không cần “kiến thức
   chatbot”, chỉ dựa vào tên + mô tả của phòng khám/dịch vụ. Schema, seed,
   migration, API/UI và ontology code đã xoá; thay bằng so khớp mô tả trực tiếp
   ở mục 4.1–4.2.
9. Phase B (geolocation trình duyệt, khoảng cách/Haversine, sắp xếp theo vị
   trí, bản đồ trong widget) không triển khai theo quyết định người dùng.
