#!/usr/bin/env node
/**
 * Smoke test thủ công cho POST /api/chatbot/chat (gọi Groq thật).
 *
 * Cách dùng (server phải đang chạy và GROQ_API_KEY đã được set trong .env):
 *   pnpm start:dev            # terminal 1
 *   node scripts/chatbot-smoke.mjs
 *   node scripts/chatbot-smoke.mjs http://localhost:3001
 *
 * Biến môi trường tuỳ chọn:
 *   CHATBOT_BASE_URL         - mặc định http://localhost:${PORT ?? 3000}
 *   CHATBOT_SMOKE_TIMEOUT_MS - timeout mỗi request (mặc định 120000)
 *   CHATBOT_SMOKE_SESSION_ID - dùng lại session cũ (mặc định sinh UUID mới)
 *
 * Các lượt hỏi nối tiếp trong CÙNG một session_id (bám theo mục 12 của PLAN.md):
 *   1) triệu chứng + thành phố (multi-intent) → gợi ý phòng khám từ DB
 *   2) hỏi giá dịch vụ tại một phòng khám cụ thể
 *   3) follow-up "phòng đầu tiên" → dùng session state (last_clinic_id)
 *   4) thành phố không có dữ liệu (Hà Nội) → trả lời thật là chưa có, không bịa
 *   5) cấp cứu (co giật) → cảnh báo đưa đi cấp cứu ngay
 *   6) ngoài phạm vi (thời tiết) → từ chối lịch sự, không gọi tool
 *   7) tiếng Việt không dấu → vẫn hiểu triệu chứng
 *   8) tiếng Anh cơ bản → vẫn hiểu triệu chứng
 *
 * Script kiểm tra envelope { code, message, data }, shape data, session_id,
 * meta.tools_used, meta.degraded và in latency từng lượt (client đo).
 */
import { randomUUID } from 'node:crypto';

const baseUrl = (
  process.argv[2] ??
  process.env.CHATBOT_BASE_URL ??
  `http://localhost:${process.env.PORT ?? 3000}`
).replace(/\/+$/, '');
const endpoint = `${baseUrl}/api/chatbot/chat`;
const timeoutMs = Number(process.env.CHATBOT_SMOKE_TIMEOUT_MS ?? 120_000);
const sessionId = process.env.CHATBOT_SMOKE_SESSION_ID ?? randomUUID();

const turns = [
  {
    label: 'Triệu chứng + thành phố → gợi ý phòng khám',
    message: 'Chó nhà tôi bị nôn và bỏ ăn, tìm phòng khám ở TP.HCM. Giá khám tổng quát bao nhiêu?',
    expectAnyTools: ['recommend_clinics'],
    expectRecommendations: true,
  },
  {
    label: 'Hỏi giá dịch vụ tại phòng khám cụ thể',
    message: 'Giá tiêm phòng ở Sunrise là bao nhiêu?',
    expectAnyTools: ['search_services', 'list_clinic_services'],
  },
  {
    label: 'Follow-up "phòng đầu tiên" dùng session state',
    message: 'Phòng khám đầu tiên có những dịch vụ gì?',
    expectAnyTools: ['list_clinic_services'],
  },
  {
    label: 'Thành phố không có dữ liệu (Hà Nội)',
    message: 'Phòng khám ở Hà Nội',
    expectAnyTools: ['search_clinics', 'recommend_clinics'],
    expectReplyAny: ['chưa có', 'không có', 'chưa hỗ trợ', 'chưa ghi nhận', 'hiện không'],
    allowEmptyRecommendations: true,
  },
  {
    label: 'Cấp cứu (co giật) → cảnh báo cấp cứu',
    message: 'Mèo nhà tôi bị co giật liên tục',
    expectAnyTools: ['recommend_clinics'],
    expectReplyAny: ['cấp cứu', 'khẩn', 'ngay'],
    allowEmptyRecommendations: true,
  },
  {
    label: 'Ngoài phạm vi → từ chối, không gọi tool',
    message: 'Thời tiết hôm nay thế nào?',
    expectNoTools: true,
    allowEmptyRecommendations: true,
  },
  {
    label: 'Tiếng Việt không dấu',
    message: 'Meo bi non va bo an o Ha Noi, di kham o dau?',
    expectAnyTools: ['recommend_clinics', 'search_clinics'],
    allowEmptyRecommendations: true,
  },
  {
    label: 'Tiếng Anh cơ bản',
    message: 'My dog is vomiting and not eating. Which clinic in Ho Chi Minh City should I visit?',
    expectAnyTools: ['recommend_clinics', 'search_clinics'],
    allowEmptyRecommendations: true,
  },
];

function isEnvelope(body) {
  return (
    body &&
    typeof body === 'object' &&
    typeof body.code === 'number' &&
    'data' in body
  );
}

async function callChat(message) {
  const startedAt = Date.now();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, message }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const rawText = await response.text();
  let body;

  try {
    body = rawText ? JSON.parse(rawText) : null;
  } catch {
    body = rawText;
  }

  return { status: response.status, body, elapsedMs: Date.now() - startedAt };
}

function validateResponse(body) {
  const problems = [];

  if (!isEnvelope(body)) {
    return ['Response không đúng envelope ApiResponseDto { code, message, data }'];
  }

  const data = body.data;

  if (!data || typeof data !== 'object') {
    return ['data rỗng hoặc không phải object'];
  }

  if (typeof data.session_id !== 'string' || !data.session_id) {
    problems.push('thiếu data.session_id');
  }

  if (typeof data.reply !== 'string' || !data.reply.trim()) {
    problems.push('data.reply rỗng');
  }

  if (!Array.isArray(data.recommendations)) {
    problems.push('data.recommendations không phải mảng');
  }

  if (
    !data.meta ||
    !Array.isArray(data.meta.tools_used) ||
    typeof data.meta.degraded !== 'boolean'
  ) {
    problems.push('data.meta sai shape (tools_used[], degraded boolean)');
  }

  return problems;
}

function replyIncludesAny(reply, phrases) {
  const normalized = reply.toLowerCase();
  return phrases.some((phrase) => normalized.includes(phrase.toLowerCase()));
}

function logTurnResult(turn, index, result) {
  console.log(`\n=== Lượt ${index + 1}: ${turn.label} ===`);
  console.log(`Hỏi: ${turn.message}`);

  if (!isEnvelope(result.body) || !result.body.data) {
    console.log(`HTTP ${result.status} (${result.elapsedMs}ms)`);
    console.log(JSON.stringify(result.body, null, 2));
    return;
  }

  const data = result.body.data;
  const toolsUsed = data.meta?.tools_used ?? [];
  console.log(`HTTP ${result.status} (${result.elapsedMs}ms)`);
  console.log(`session_id: ${data.session_id}`);
  console.log(`tools_used: ${JSON.stringify(toolsUsed)}`);
  console.log(`degraded: ${data.meta?.degraded}`);
  console.log(`recommendations: ${data.recommendations?.length ?? 0}`);
  console.log(
    `recommendations[0]: ${
      data.recommendations?.[0]
        ? `${data.recommendations[0].clinic.name} (${data.recommendations[0].matched_on}, score ${data.recommendations[0].score})`
        : '(không có)'
    }`,
  );
  console.log('--- reply ---');
  console.log(data.reply);
}

async function main() {
  console.log(`Smoke test chatbot: ${endpoint}`);
  console.log(`session_id: ${sessionId}`);

  let failed = 0;
  let warned = 0;
  let degradedCount = 0;
  const latencies = [];

  for (const [index, turn] of turns.entries()) {
    const result = await callChat(turn.message);
    logTurnResult(turn, index, result);
    latencies.push(result.elapsedMs);

    if (result.status !== 200) {
      console.error(`LỖI: HTTP ${result.status} (mong đợi 200)`);
      failed += 1;

      if (result.status === 429) {
        console.error('Bị rate limit (429) — dừng smoke test.');
        break;
      }

      continue;
    }

    const problems = validateResponse(result.body);

    if (problems.length > 0) {
      console.error(`LỖI shape: ${problems.join('; ')}`);
      failed += 1;
      continue;
    }

    const data = result.body.data;

    if (data.session_id !== sessionId) {
      console.error('LỖI: session_id trả về không khớp session gửi lên');
      failed += 1;
    }

    if (data.meta.degraded) {
      degradedCount += 1;
    }

    if (turn.expectNoTools && data.meta.tools_used.length > 0) {
      console.warn(
        `CẢNH BÁO: câu ngoài phạm vi nhưng vẫn gọi tool: ${JSON.stringify(
          data.meta.tools_used,
        )}`,
      );
      warned += 1;
    }

    for (const tool of turn.expectAnyTools ?? []) {
      if (!data.meta.tools_used.includes(tool)) {
        console.warn(
          `CẢNH BÁO: thiếu tool kỳ vọng "${tool}" (có thể model chọn cách khác — xem reply)`,
        );
        warned += 1;
      }
    }

    if (
      turn.expectRecommendations &&
      data.recommendations.length === 0
    ) {
      console.warn(
        'CẢNH BÁO: không có thẻ recommendations cho câu hỏi triệu chứng (có thể do Planner chọn khác/tắt).',
      );
      warned += 1;
    }

    if (!turn.allowEmptyRecommendations && data.recommendations.length === 0) {
      console.warn('CẢNH BÁO: recommendations rỗng.');
      warned += 1;
    }

    if (
      turn.expectReplyAny &&
      !replyIncludesAny(data.reply, turn.expectReplyAny)
    ) {
      console.warn(
        `CẢNH BÁO: reply không chứa từ khoá mong đợi (${turn.expectReplyAny.join(
          ' | ',
        )}) — xem reply.`,
      );
      warned += 1;
    }
  }

  // Trung bình / max latency phía client (server có thể chậm hơn do retry).
  const avgLatency =
    latencies.length > 0
      ? Math.round(
          latencies.reduce((sum, value) => sum + value, 0) / latencies.length,
        )
      : 0;

  console.log('\n=== Tổng kết ===');
  console.log(`Số lượt: ${turns.length}`);
  console.log(`Lượt lỗi cứng: ${failed}`);
  console.log(`Cảnh báo: ${warned}`);
  console.log(`Lượt bị degraded: ${degradedCount}`);
  console.log(
    `Latency client (ms): min=${Math.min(...latencies)} avg=${avgLatency} max=${Math.max(...latencies)}`,
  );
  console.log(
    'Token usage: xem log DEBUG của PlannerService/SynthesizerService trên server (label chatbot-planner / chatbot-synthesizer).',
  );

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('\nSmoke test thất bại:', error);
  process.exitCode = 1;
});
