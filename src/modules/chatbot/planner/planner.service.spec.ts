import { AiModelError, AiOutputError, type AiService } from '@nestjs/ai';
import { vi } from 'vitest';
import {
  PLANNER_MAX_OUTPUT_TOKENS,
  PLANNER_MODEL,
} from '../chatbot.constants.js';
import type { AnyChatbotTool } from '../executor/tool.types.js';
import { createEmptySessionState } from '../session/session.types.js';
import { PlannerService } from './planner.service.js';
import { PlannerOutputSchema } from './planner.schemas.js';

function makeTools(): AnyChatbotTool[] {
  return (
    [
      'search_clinics',
      'get_clinic_details',
      'list_clinic_services',
      'search_services',
      'recommend_clinics',
    ] as const
  ).map((name) => ({
    name,
    description: `Mô tả ${name}`,
    argsSchema: {} as never,
    execute: vi.fn(),
  }));
}

function baseArgs(overrides: Record<string, unknown> = {}) {
  return {
    name: null,
    city: null,
    clinic_id: null,
    clinic_name: null,
    keyword: null,
    symptoms: [],
    species: null,
    ...overrides,
  };
}

function validPlan(overrides: Record<string, unknown> = {}) {
  return {
    sub_queries: [
      {
        id: 'q1',
        tool: 'recommend_clinics',
        args: baseArgs({ symptoms: ['non'], city: 'Ho Chi Minh City', species: 'cat' }),
      },
    ],
    clarification: null,
    ...overrides,
  };
}

function buildPlanner(generateObject: ReturnType<typeof vi.fn>) {
  const ai = { generateObject } as unknown as AiService;
  const tools = makeTools();
  const registry = {
    list: () => tools,
    get: (name: string) => tools.find((tool) => tool.name === name),
  };
  const planner = new PlannerService(ai, registry as never);

  return { planner, generateObject };
}

const input = {
  message: 'Mèo nhà mình bị nôn, nên đi khám ở đâu?',
  history: [],
  state: createEmptySessionState(),
};

describe('PlannerService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gọi AiService.generateObject với schema Planner, model mặc định và trả plan hợp lệ', async () => {
    const generateObject = vi.fn().mockResolvedValue({ object: validPlan() });
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(generateObject).toHaveBeenCalledTimes(1);
    const call = generateObject.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.model).toBe(PLANNER_MODEL);
    expect(call.schema).toBe(PlannerOutputSchema);
    expect(call.maxOutputTokens).toBe(PLANNER_MAX_OUTPUT_TOKENS);
    expect(call.temperature).toBeLessThanOrEqual(0.2);
    expect(call.instructions).toContain('recommend_clinics');
    expect(call.instructions).toContain('Mô tả recommend_clinics');
    expect(call.prompt).toContain(input.message);
    expect(result.degraded).toBe(false);
    expect(result.clarification).toBeNull();
    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toMatchObject({
      id: 'q1',
      tool: 'recommend_clinics',
      args: { symptoms: ['non'], city: 'Ho Chi Minh City', species: 'cat' },
    });
  });

  it('yêu cầu clarification bằng tiếng Anh khi ngôn ngữ hội thoại là en', async () => {
    const generateObject = vi.fn().mockResolvedValue({ object: validPlan() });
    const { planner } = buildPlanner(generateObject);

    await planner.plan({ ...input, language: 'en' });

    const call = generateObject.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.prompt).toContain(
      'clarification.question (nếu có) phải viết hoàn toàn bằng tiếng Anh',
    );
  });

  it('JSON Schema gửi Groq có additionalProperties: false trên mọi object, kể cả clarification trong anyOf', () => {
    const standard = PlannerOutputSchema['~standard'] as unknown as {
      jsonSchema: {
        input: (options: { target: string }) => Record<string, unknown>;
      };
    };
    const root = standard.jsonSchema.input({ target: 'draft-07' });

    const objectSchemas: Record<string, unknown>[] = [];
    const visit = (node: unknown) => {
      if (Array.isArray(node)) {
        node.forEach(visit);
        return;
      }
      if (!node || typeof node !== 'object') return;

      const record = node as Record<string, unknown>;
      if (record.type === 'object') {
        objectSchemas.push(record);
      }
      Object.values(record).forEach(visit);
    };
    visit(root);

    expect(objectSchemas).toHaveLength(4);
    for (const schema of objectSchemas) {
      expect(schema.additionalProperties).toBe(false);
    }
  });

  it('có clarification → bỏ sub_queries, chuẩn hoá missing, chỉ hỏi lại', async () => {
    const generateObject = vi.fn().mockResolvedValue({
      object: validPlan({
        clarification: {
          question: '  Bạn cho mình biết phòng khám nào nhé?  ',
          missing: [' tên phòng khám ', 'tên phòng khám', ''],
        },
      }),
    });
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(result.degraded).toBe(false);
    expect(result.subQueries).toEqual([]);
    expect(result.clarification).toEqual({
      question: 'Bạn cho mình biết phòng khám nào nhé?',
      missing: ['tên phòng khám'],
    });
  });

  it('clarification.question rỗng được coi như null', async () => {
    const generateObject = vi.fn().mockResolvedValue({
      object: validPlan({
        clarification: { question: '   ', missing: ['city'] },
      }),
    });
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(result.clarification).toBeNull();
    expect(result.subQueries).toHaveLength(1);
  });

  it('chuẩn hoá id trùng/rỗng thành id duy nhất', async () => {
    const subQueries = ['q1', '', 'q1', 'q1'].map((id) => ({
      id,
      tool: 'search_clinics',
      args: baseArgs(),
    }));
    const generateObject = vi
      .fn()
      .mockResolvedValue({ object: { sub_queries: subQueries, clarification: null } });
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(result.degraded).toBe(false);
    expect(result.subQueries.map((subQuery) => subQuery.id)).toEqual([
      'q1',
      'q2',
      'q1-3',
      'q1-4',
    ]);
    expect(generateObject).toHaveBeenCalledTimes(1);
  });

  it('output sai schema → gọi Groq sửa 1 lần kèm lỗi validate; sửa được → không degraded', async () => {
    const generateObject = vi
      .fn()
      .mockResolvedValueOnce({
        object: {
          sub_queries: [{ id: 'q1', tool: 'unknown_tool', args: baseArgs() }],
          clarification: null,
        },
      })
      .mockResolvedValueOnce({ object: validPlan() });
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(generateObject).toHaveBeenCalledTimes(2);
    const repairCall = generateObject.mock.calls[1]![0] as Record<string, unknown>;
    expect(repairCall.prompt).toContain('Sửa lỗi định dạng');
    expect(repairCall.prompt).toContain('Lần trả lời trước không hợp lệ');
    expect(repairCall.prompt).toContain(input.message);
    expect(result.degraded).toBe(false);
    expect(result.subQueries[0]!.tool).toBe('recommend_clinics');
  });

  it('AiOutputError từ AiService được thử sửa 1 lần với output cũ (tối đa 2000 ký tự)', async () => {
    const hugeOutput = `{"broken": "${'x'.repeat(5000)}"}`;
    const generateObject = vi
      .fn()
      .mockRejectedValueOnce(
        new AiOutputError('không parse được JSON', hugeOutput),
      )
      .mockResolvedValueOnce({ object: validPlan() });
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(generateObject).toHaveBeenCalledTimes(2);
    const repairPrompt = (generateObject.mock.calls[1]![0] as { prompt: string })
      .prompt;
    expect(repairPrompt).toContain('không parse được JSON');
    expect(repairPrompt).toContain('<invalid_output>');
    expect(repairPrompt).not.toContain('x'.repeat(2500));
    expect(result.degraded).toBe(false);
  });

  it('sửa lỗi vẫn thất bại → rule-based fallback, degraded = true', async () => {
    const generateObject = vi
      .fn()
      .mockRejectedValueOnce(new AiOutputError('bad json', '{bad'))
      .mockRejectedValueOnce(new AiOutputError('still bad', '{still bad'));
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan(input);

    expect(generateObject).toHaveBeenCalledTimes(2);
    expect(result.degraded).toBe(true);
    expect(result.clarification).toBeNull();
    expect(result.subQueries.map((subQuery) => subQuery.tool)).toEqual([
      'recommend_clinics',
    ]);
    expect(result.subQueries[0]!.args.symptoms.join(' ')).toContain('non');
  });

  it('AiModelError (timeout/429/mất mạng) → không gọi sửa, fallback rule-based ngay', async () => {
    const generateObject = vi.fn().mockRejectedValue(new AiModelError([]));
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan({
      ...input,
      message: 'Giá tiêm phòng ở TP.HCM bao nhiêu?',
    });

    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(result.degraded).toBe(true);
    expect(result.subQueries[0]).toMatchObject({
      tool: 'search_services',
      args: { keyword: 'tiêm phòng', city: 'Ho Chi Minh City' },
    });
  });

  it('fallback rule-based chuyển mô tả bệnh cho tool mà không cần từ điển', async () => {
    const generateObject = vi.fn().mockRejectedValue(new AiModelError([]));
    const { planner } = buildPlanner(generateObject);

    const result = await planner.plan({
      ...input,
      message: 'Mèo bị hội chứng đặc biệt',
    });

    expect(result.degraded).toBe(true);
    expect(result.subQueries[0]!.tool).toBe('recommend_clinics');
    expect(result.subQueries[0]!.args.symptoms.join(' ')).toContain(
      'hoi chung dac biet',
    );
  });

  it('gửi lịch sử + state vào prompt Planner', async () => {
    const generateObject = vi.fn().mockResolvedValue({ object: validPlan() });
    const { planner } = buildPlanner(generateObject);
    const state = {
      ...createEmptySessionState(),
      last_clinics: [{ id: 'c1', name: 'Sunrise Pet Clinic' }],
      last_clinic_id: 'c1',
      last_filters: { city: 'Ho Chi Minh City', species: 'cat' as const },
    };

    await planner.plan({
      message: 'Phòng đó có dịch vụ gì?',
      history: [
        {
          role: 'user',
          content: 'Tìm phòng khám cho mèo bị nôn',
          at: '2026-01-01T00:00:00.000Z',
        },
        {
          role: 'assistant',
          content: 'Gợi ý Sunrise Pet Clinic...',
          at: '2026-01-01T00:00:01.000Z',
        },
      ],
      state,
    });

    const prompt = (generateObject.mock.calls[0]![0] as { prompt: string }).prompt;
    expect(prompt).toContain('Sunrise Pet Clinic');
    expect(prompt).toContain('"city":"Ho Chi Minh City"');
    expect(prompt).toContain('Người dùng: Tìm phòng khám cho mèo bị nôn');
    expect(prompt).toContain('Trợ lý: Gợi ý Sunrise Pet Clinic...');
    expect(prompt).toContain('<user_message>');
  });
});
