import {
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import {
  CHATBOT_MESSAGES,
  CHATBOT_SESSION_VERSION,
  PLANNER_HISTORY_MAX_MESSAGES,
  SYNTHESIZER_HISTORY_MAX_MESSAGES,
} from './chatbot.constants.js';
import {
  ChatbotService,
  buildRecommendationCards,
} from './chatbot.service.js';
import type { QueryExecutorService } from './executor/query-executor.service.js';
import type { PlannerService } from './planner/planner.service.js';
import type { ClinicRecommendationResult } from './recommendation/clinic-recommendation.service.js';
import {
  createEmptySession,
  type ChatHistoryMessage,
  type ChatSession,
} from './session/session.types.js';
import type { ChatSessionService } from './session/chat-session.service.js';
import type { SynthesizerService } from './synthesizer/synthesizer.service.js';

function clinic(id: string, name = `Clinic ${id}`) {
  return {
    id,
    name,
    description: 'Mô tả',
    address: '18 Nguyen Hue',
    city: 'Ho Chi Minh City',
    phone: '0909000001',
    email: 'clinic@example.com',
    logo_url: 'https://example.com/logo.png',
  };
}

function recommendationResult(
  ids: string[] = ['c1', 'c2'],
  overrides: Partial<ClinicRecommendationResult> = {},
): ClinicRecommendationResult {
  return {
    matches: ids.map((id, index) => ({
      clinic: clinic(id),
      matched_services: [
        {
          id: `svc-${id}`,
          name: 'General Check-up',
          description: 'Khám tổng quát',
          symptoms: 'Sốt, nôn',
          price: '200000.00',
          duration_minutes: 30,
        },
      ],
      reasons: [`Có dịch vụ phù hợp (${id})`],
      score: 6 - index,
      matched_on: 'symptom' as const,
      matched_terms: ['nôn'],
    })),
    total_matched: ids.length,
    emergency: false,
    emergency_terms: [],
    emergency_advice: null,
    city_filter: null,
    city_has_clinics: true,
    clinics_without_city: 0,
    available_cities: ['Ho Chi Minh City'],
    available_services: [],
    species_note: null,
    unmatched_symptoms: [],
    top_n: 3,
    ...overrides,
  };
}

function recommendRecord(ids: string[], subQueryId = 'q1') {
  return {
    subQueryId,
    tool: 'recommend_clinics',
    args: { city: 'TP.HCM' },
    result: {
      ok: true,
      tool: 'recommend_clinics' as const,
      data: recommendationResult(ids),
      error: null,
    },
  };
}

function buildChatbot(
  options: {
    config?: Record<string, string | undefined>;
    session?: ChatSession;
    enabled?: string;
  } = {},
) {
  const config = {
    get: vi.fn((key: string) =>
      key === 'CHATBOT_ENABLED' ? options.enabled : options.config?.[key],
    ),
  };
  const sessions = {
    createSessionId: vi.fn(() => 'generated-session-id'),
    acquireLock: vi.fn().mockResolvedValue('lock-token'),
    releaseLock: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(options.session ?? createEmptySession()),
    save: vi.fn().mockResolvedValue(undefined),
  };
  const planner = {
    plan: vi.fn(),
  };
  const executor = {
    execute: vi.fn(),
  };
  const synthesizer = {
    synthesize: vi.fn().mockResolvedValue('Câu trả lời từ Synthesizer'),
  };

  const service = new ChatbotService(
    config as unknown as ConfigService,
    sessions as unknown as ChatSessionService,
    planner as unknown as PlannerService,
    executor as unknown as QueryExecutorService,
    synthesizer as unknown as SynthesizerService,
  );

  return { service, config, sessions, planner, executor, synthesizer };
}

function planWith(
  subQueries: Array<{ id: string; tool: string; args: Record<string, unknown> }> = [
    {
      id: 'q1',
      tool: 'recommend_clinics',
      args: {
        name: null,
        city: 'TP.HCM',
        clinic_id: null,
        clinic_name: null,
        keyword: null,
        symptoms: ['non'],
        species: 'cat',
      },
    },
  ],
  overrides: Record<string, unknown> = {},
) {
  return {
    subQueries,
    clarification: null,
    degraded: false,
    ...overrides,
  };
}

function longHistory(turns: number): ChatHistoryMessage[] {
  const messages: ChatHistoryMessage[] = [];

  for (let index = 0; index < turns; index += 1) {
    messages.push(
      {
        role: 'user',
        content: `câu hỏi ${index} ${'x'.repeat(10)}`,
        at: '2026-01-01T00:00:00.000Z',
      },
      {
        role: 'assistant',
        content: `câu trả lời ${index} ${'y'.repeat(10)}`,
        at: '2026-01-01T00:00:01.000Z',
      },
    );
  }

  return messages;
}

describe('ChatbotService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('buildRecommendationCards', () => {
    it('ghép card từ kết quả recommend_clinics thành công, bỏ qua kết quả lỗi', () => {
      const cards = buildRecommendationCards([
        {
          subQueryId: 'q1',
          tool: 'recommend_clinics',
          args: {},
          result: {
            ok: true,
            tool: 'recommend_clinics',
            data: recommendationResult(['c1', 'c2'], { emergency: true }),
            error: null,
          },
        },
        {
          subQueryId: 'q2',
          tool: 'recommend_clinics',
          args: {},
          result: {
            ok: false,
            tool: 'recommend_clinics',
            data: null,
            error: 'lỗi',
          },
        },
      ]);

      expect(cards).toHaveLength(2);
      expect(cards[0]).toEqual({
        clinic: clinic('c1'),
        services: [
          {
            id: 'svc-c1',
            name: 'General Check-up',
            description: 'Khám tổng quát',
            symptoms: 'Sốt, nôn',
            price: '200000.00',
            duration_minutes: 30,
          },
        ],
        reasons: ['Có dịch vụ phù hợp (c1)'],
        score: 6,
        matched_on: 'symptom',
      });
      expect(cards[1]!.clinic.id).toBe('c2');
    });

    it('khử trùng clinic giữa nhiều kết quả và bỏ qua tool khác', () => {
      const cards = buildRecommendationCards([
        recommendRecord(['c1', 'c2'], 'q1'),
        recommendRecord(['c2', 'c3'], 'q2') as never,
        {
          subQueryId: 'q3',
          tool: 'search_clinics',
          args: {},
          result: { ok: true, tool: 'search_clinics', data: {}, error: null },
        },
      ]);

      expect(cards.map((card) => card.clinic.id)).toEqual(['c1', 'c2', 'c3']);
    });
  });

  it('luồng đầy đủ: lock → planner → executor → synthesizer → lưu phiên → trả response', async () => {
    const { service, sessions, planner, executor, synthesizer } = buildChatbot();
    planner.plan.mockResolvedValue(planWith());
    const recommendation = recommendationResult(['c1', 'c2']);
    const results = [
      {
        subQueryId: 'q1',
        tool: 'recommend_clinics' as const,
        args: { city: 'TP.HCM', species: 'cat' },
        result: {
          ok: true,
          tool: 'recommend_clinics' as const,
          data: recommendation,
          error: null,
        },
      },
    ];
    executor.execute.mockResolvedValue({
      results,
      toolsUsed: ['recommend_clinics'],
      hadErrors: false,
    });

    const response = await service.chat({
      message: '  Mèo nhà mình bị nôn  ',
    });

    expect(sessions.createSessionId).toHaveBeenCalledTimes(1);
    expect(sessions.acquireLock).toHaveBeenCalledWith('generated-session-id');
    expect(planner.plan).toHaveBeenCalledWith({
      message: 'Mèo nhà mình bị nôn',
      history: [],
      state: createEmptySession().state,
      language: 'vi',
    });
    expect(executor.execute).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ tool: 'recommend_clinics' }),
      ]),
      {
        sessionId: 'generated-session-id',
        state: createEmptySession().state,
        language: 'vi',
      },
    );
    expect(synthesizer.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Mèo nhà mình bị nôn',
        history: [],
        clarification: null,
        toolResults: results,
        degraded: false,
        language: 'vi',
      }),
    );

    expect(response).toEqual({
      session_id: 'generated-session-id',
      reply: 'Câu trả lời từ Synthesizer',
      recommendations: [
        expect.objectContaining({
          clinic: expect.objectContaining({ id: 'c1' }),
          matched_on: 'symptom',
        }),
        expect.objectContaining({
          clinic: expect.objectContaining({ id: 'c2' }),
        }),
      ],
      meta: { tools_used: ['recommend_clinics'], degraded: false },
    });

    expect(sessions.save).toHaveBeenCalledTimes(1);
    const [savedId, saved] = sessions.save.mock.calls[0] as [string, ChatSession];
    expect(savedId).toBe('generated-session-id');
    expect(saved.version).toBe(CHATBOT_SESSION_VERSION);
    expect(saved.history.map((item) => [item.role, item.content])).toEqual([
      ['user', 'Mèo nhà mình bị nôn'],
      ['assistant', 'Câu trả lời từ Synthesizer'],
    ]);
    expect(saved.state.last_clinics).toEqual([
      { id: 'c1', name: 'Clinic c1' },
      { id: 'c2', name: 'Clinic c2' },
    ]);
    expect(saved.state.last_clinic_id).toBe('c1');
    expect(saved.state.last_filters.city).toBe('TP.HCM');
    expect(saved.state.pending_clarification).toBeNull();
    expect(sessions.releaseLock).toHaveBeenCalledWith(
      'generated-session-id',
      'lock-token',
    );
  });

  it('có session_id → tái sử dụng phiên, gửi cửa sổ lịch sử đã cắt cho Planner/Synthesizer', async () => {
    const existing: ChatSession = {
      ...createEmptySession(),
      history: longHistory(15),
      state: {
        last_clinics: [{ id: 'old-1', name: 'Clinic old-1' }],
        last_clinic_id: 'old-1',
        last_filters: { city: 'Hà Nội', species: 'dog' },
        pending_clarification: {
          question: 'Thành phố nào?',
          missing: ['city'],
        },
      },
    };
    const { service, sessions, planner, executor, synthesizer } = buildChatbot({
      session: existing,
    });
    planner.plan.mockResolvedValue(planWith([]));
    executor.execute.mockResolvedValue({
      results: [],
      toolsUsed: [],
      hadErrors: false,
    });

    await service.chat({
      session_id: '8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11',
      message: 'Phòng đó có dịch vụ gì?',
    });

    expect(sessions.createSessionId).not.toHaveBeenCalled();
    expect(sessions.get).toHaveBeenCalledWith(
      '8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11',
    );
    const planArgs = planner.plan.mock.calls[0]![0] as {
      history: ChatHistoryMessage[];
      state: unknown;
    };
    expect(planArgs.history).toHaveLength(PLANNER_HISTORY_MAX_MESSAGES);
    expect(planArgs.history[0]!.content).toContain('câu hỏi 11');
    expect(planArgs.state).toBe(existing.state);

    const synthArgs = synthesizer.synthesize.mock.calls[0]![0] as {
      history: ChatHistoryMessage[];
    };
    expect(synthArgs.history).toHaveLength(SYNTHESIZER_HISTORY_MAX_MESSAGES);
    expect(synthArgs.history[0]!.content).toContain('câu hỏi 12');

    const [savedId, saved] = sessions.save.mock.calls[0] as [string, ChatSession];
    expect(savedId).toBe('8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11');
    // pending_clarification cũ được xoá sau khi lượt này xử lý xong.
    expect(saved.state.pending_clarification).toBeNull();
    expect(saved.history.at(-2)).toMatchObject({
      role: 'user',
      content: 'Phòng đó có dịch vụ gì?',
    });
  });

  it('xác định ngôn ngữ theo tin nhắn (không phụ thuộc locale UI) và fallback về locale khi câu mơ hồ', async () => {
    for (const testCase of [
      {
        message: 'My dog is vomiting',
        locale: 'vi' as const,
        expected: 'en',
      },
      {
        message: 'Mèo nhà mình bị nôn',
        locale: 'en' as const,
        expected: 'vi',
      },
      {
        message: 'ok',
        locale: 'en' as const,
        expected: 'en',
      },
      {
        message: 'ok',
        expected: 'vi',
      },
    ]) {
      const { service, planner, executor, synthesizer } = buildChatbot();
      planner.plan.mockResolvedValue(planWith([]));
      executor.execute.mockResolvedValue({
        results: [],
        toolsUsed: [],
        hadErrors: false,
      });

      await service.chat({
        message: testCase.message,
        ...(testCase.locale ? { locale: testCase.locale } : {}),
      });

      expect(planner.plan).toHaveBeenCalledWith(
        expect.objectContaining({ language: testCase.expected }),
      );
      expect(executor.execute).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ language: testCase.expected }),
      );
      expect(synthesizer.synthesize).toHaveBeenCalledWith(
        expect.objectContaining({ language: testCase.expected }),
      );
    }
  });

  it('planner.degraded hoặc tool lỗi → meta.degraded = true và synthesizer nhận degraded', async () => {
    const { service, planner, executor, synthesizer } = buildChatbot();
    planner.plan.mockResolvedValue(planWith(undefined, { degraded: true }));
    executor.execute.mockResolvedValue({
      results: [
        {
          subQueryId: 'q1',
          tool: 'recommend_clinics',
          args: {},
          result: {
            ok: false,
            tool: 'recommend_clinics',
            data: null,
            error: 'Không thể gợi ý phòng khám lúc này.',
          },
        },
      ],
      toolsUsed: ['recommend_clinics'],
      hadErrors: true,
    });

    const response = await service.chat({ message: 'Mèo bị nôn' });

    expect(synthesizer.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ degraded: true }),
    );
    expect(response.meta).toEqual({
      tools_used: ['recommend_clinics'],
      degraded: true,
    });
    expect(response.recommendations).toEqual([]);
  });

  it('clarification: không gọi executor, hỏi lại và lưu pending_clarification', async () => {
    const { service, sessions, planner, executor, synthesizer } = buildChatbot();
    planner.plan.mockResolvedValue({
      subQueries: [],
      clarification: {
        question: 'Bạn muốn tìm phòng khám ở thành phố nào?',
        missing: ['city'],
      },
      degraded: false,
    });

    const response = await service.chat({ message: 'Tìm phòng khám giúp tôi' });

    expect(executor.execute).not.toHaveBeenCalled();
    expect(synthesizer.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        clarification: {
          question: 'Bạn muốn tìm phòng khám ở thành phố nào?',
          missing: ['city'],
        },
        toolResults: [],
      }),
    );
    expect(response.meta).toEqual({ tools_used: [], degraded: false });
    expect(response.recommendations).toEqual([]);
    const saved = sessions.save.mock.calls[0]![1] as ChatSession;
    expect(saved.state.pending_clarification).toEqual({
      question: 'Bạn muốn tìm phòng khám ở thành phố nào?',
      missing: ['city'],
    });
  });

  it('Synthesizer lỗi khi có clarification → vẫn trả câu hỏi clarification, degraded = true', async () => {
    const { service, sessions, planner, synthesizer } = buildChatbot();
    planner.plan.mockResolvedValue({
      subQueries: [],
      clarification: { question: 'Bạn cho biết thành phố nhé?', missing: ['city'] },
      degraded: false,
    });
    synthesizer.synthesize.mockRejectedValue(new Error('Groq down'));

    const response = await service.chat({ message: 'Tìm phòng khám' });

    expect(response.reply).toBe('Bạn cho biết thành phố nhé?');
    expect(response.meta).toEqual({ tools_used: [], degraded: true });
    expect(sessions.save).toHaveBeenCalledTimes(1);
    expect(sessions.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('Synthesizer lỗi khi không có clarification → 503, không lưu phiên, vẫn nhả lock', async () => {
    const { service, sessions, planner, executor, synthesizer } = buildChatbot();
    planner.plan.mockResolvedValue(planWith([]));
    executor.execute.mockResolvedValue({
      results: [],
      toolsUsed: [],
      hadErrors: false,
    });
    synthesizer.synthesize.mockRejectedValue(new Error('Groq down'));

    await expect(service.chat({ message: 'Giá tiêm phòng?' })).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(service.chat({ message: 'Giá tiêm phòng?' })).rejects.toThrow(
      CHATBOT_MESSAGES.unavailable,
    );
    expect(sessions.save).not.toHaveBeenCalled();
    expect(sessions.releaseLock).toHaveBeenCalled();
  });

  it('session đang bị khoá → 409 Conflict, không xử lý tiếp và không nhả lock hộ', async () => {
    const { service, sessions, planner } = buildChatbot();
    sessions.acquireLock.mockResolvedValue(null);

    await expect(service.chat({ message: 'Xin chào' })).rejects.toThrow(
      ConflictException,
    );
    expect(sessions.get).not.toHaveBeenCalled();
    expect(planner.plan).not.toHaveBeenCalled();
    expect(sessions.releaseLock).not.toHaveBeenCalled();
  });

  it('CHATBOT_ENABLED=false/0/off → 503 disabled, không đụng session/lock', async () => {
    for (const value of ['false', 'FALSE', '0', 'off']) {
      const { service, sessions } = buildChatbot({ enabled: value });

      await expect(service.chat({ message: 'Xin chào' })).rejects.toThrow(
        CHATBOT_MESSAGES.disabled,
      );
      expect(sessions.acquireLock).not.toHaveBeenCalled();
    }

    const enabled = buildChatbot({ enabled: 'true' });
    enabled.planner.plan.mockResolvedValue(planWith([]));
    enabled.executor.execute.mockResolvedValue({
      results: [],
      toolsUsed: [],
      hadErrors: false,
    });
    await expect(
      enabled.service.chat({ message: 'Xin chào' }),
    ).resolves.toBeDefined();
  });

  it('lỗi bất ngờ trong lúc xử lý vẫn nhả lock', async () => {
    const { service, sessions, planner } = buildChatbot();
    planner.plan.mockRejectedValue(new Error('unexpected'));

    await expect(service.chat({ message: 'Xin chào' })).rejects.toThrow(
      'unexpected',
    );
    expect(sessions.releaseLock).toHaveBeenCalledWith(
      'generated-session-id',
      'lock-token',
    );
  });
});
