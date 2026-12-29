import type { ToolExecutionRecord } from '../executor/query-executor.service.js';
import type { ClinicRecommendationResult } from '../recommendation/clinic-recommendation.service.js';
import { createEmptySessionState } from '../session/session.types.js';
import {
  buildSynthesizerInstructions,
  buildSynthesizerPrompt,
  formatPriceForSynthesis,
  trimToolResultForSynthesis,
  type SynthesizerInput,
} from './synthesizer.prompt.js';

function clinic(id: string) {
  return {
    id,
    name: `Clinic ${id}`,
    description: null,
    address: '1 Main St',
    city: 'Ho Chi Minh City',
    phone: '0909',
    email: null,
    logo_url: null,
  };
}

function service(index: number) {
  return {
    id: `svc-${index}`,
    name: `Service ${index}`,
    description: null,
    symptoms: null,
    price: '100000.00',
    duration_minutes: 30,
  };
}

function recommendRecord(matchCount = 4, servicesPerMatch = 4): ToolExecutionRecord {
  const data: ClinicRecommendationResult = {
    matches: Array.from({ length: matchCount }, (_, matchIndex) => ({
      clinic: clinic(`c${matchIndex}`),
      matched_services: Array.from({ length: servicesPerMatch }, (_, i) =>
        service(matchIndex * 10 + i),
      ),
      reasons: [`Lý do ${matchIndex}`],
      score: 6 - matchIndex,
      matched_on: 'symptom' as const,
      matched_terms: ['nôn'],
    })),
    total_matched: matchCount,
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
  };

  return {
    subQueryId: 'q1',
    tool: 'recommend_clinics',
    args: {},
    result: { ok: true, tool: 'recommend_clinics', data, error: null },
  };
}

function searchServicesRecord(count: number): ToolExecutionRecord {
  return {
    subQueryId: 'q2',
    tool: 'search_services',
    args: {},
    result: {
      ok: true,
      tool: 'search_services',
      data: {
        items: Array.from({ length: count }, (_, index) => ({
          clinic: {
            id: `c${index}`,
            name: `Clinic c${index}`,
            address: '1 Main St',
            city: 'Ho Chi Minh City',
            phone: '0909',
            logo_url: null,
          },
          service: service(index),
          matched_in: 'name' as const,
        })),
        total: count,
        filters: { keyword: 'tiêm phòng', city: null },
      },
      error: null,
    },
  };
}

describe('synthesizer prompt', () => {
  it('instructions nêu rõ các ràng buộc chống bịa, cảnh báo cấp cứu, giá, clarification', () => {
    const instructions = buildSynthesizerInstructions();

    expect(instructions).toContain('CHỈ dùng dữ liệu');
    expect(instructions).toContain('không bịa');
    expect(instructions).toContain('cùng ngôn ngữ');
    expect(instructions).toContain('bản địa hoá');
    expect(instructions).toContain('cấp cứu');
    expect(instructions).toContain('Giá giữ đúng');
    expect(instructions).toContain('clarification.question');
    expect(instructions).toContain('general_checkup');
    expect(instructions).toContain('species_note');
    expect(instructions).toContain('Markdown chuẩn');
    expect(instructions).toContain('KHÔNG liệt kê lại chi tiết');
  });

  it('buộc trả lời tiếng Anh khi ngôn ngữ hội thoại là en', () => {
    const instructions = buildSynthesizerInstructions('en');
    expect(instructions).toContain('NGÔN NGỮ TRẢ LỜI BẮT BUỘC: Tiếng Anh (English)');
    expect(instructions).toContain('không được dịch sang tiếng Việt');

    const prompt = buildSynthesizerPrompt({
      message: 'hello',
      history: [],
      state: createEmptySessionState(),
      clarification: null,
      toolResults: [],
      degraded: false,
      language: 'en',
    });
    expect(prompt).toContain('NGÔN NGỮ TRẢ LỜI BẮT BUỘC: Tiếng Anh (English)');
    expect(prompt).toContain('không được dịch sang tiếng Việt');
  });

  it('định dạng giá VND dễ đọc thay cho giá thô trong kết quả tool', () => {
    expect(formatPriceForSynthesis('200000.00')).toBe('200.000 ₫');
    expect(formatPriceForSynthesis(40)).toBe('40 ₫');
    expect(formatPriceForSynthesis('không rõ')).toBe('không rõ');

    const { view } = trimToolResultForSynthesis(recommendRecord(1, 2));
    const match = (view.data as {
      matches: Array<{
        matched_services: Array<{ price: string }>;
      }>;
    }).matches[0]!;

    expect(match.matched_services.map((item) => item.price)).toEqual([
      '100.000 ₫',
      '100.000 ₫',
    ]);
  });

  it('trim recommend_clinics: tối đa 3 match và tổng dịch vụ theo budget (mặc định 10)', () => {
    const { view, servicesUsed } = trimToolResultForSynthesis(
      recommendRecord(4, 4),
    );
    const data = view.data as {
      matches: Array<{ matched_services: unknown[] }>;
      emergency: boolean;
      available_cities: string[];
    };

    expect(data.matches).toHaveLength(3);
    expect(
      data.matches.reduce((sum, match) => sum + match.matched_services.length, 0),
    ).toBe(10);
    expect(data.matches.map((match) => match.matched_services.length)).toEqual([
      4, 4, 2,
    ]);
    expect(servicesUsed).toBe(10);
    expect(data.emergency).toBe(false);
    expect(data.available_cities).toEqual(['Ho Chi Minh City']);
  });

  it('trim kết quả lỗi thành { tool, ok: false, error }', () => {
    const { view, servicesUsed } = trimToolResultForSynthesis({
      subQueryId: 'q1',
      tool: 'search_services',
      args: {},
      result: {
        ok: false,
        tool: 'search_services',
        data: null,
        error: 'Không thể tìm dịch vụ lúc này.',
      },
    });

    expect(view).toEqual({
      tool: 'search_services',
      ok: false,
      error: 'Không thể tìm dịch vụ lúc này.',
    });
    expect(servicesUsed).toBe(0);
  });

  it('trim search_clinics tối đa 5 phòng khám', () => {
    const { view, servicesUsed } = trimToolResultForSynthesis({
      subQueryId: 'q1',
      tool: 'search_clinics',
      args: {},
      result: {
        ok: true,
        tool: 'search_clinics',
        data: {
          items: Array.from({ length: 10 }, (_, index) => clinic(`c${index}`)),
          total: 10,
          available_cities: [],
          filters: { name: null, city: null },
        },
        error: null,
      },
    });

    expect(
      (view.data as { items: unknown[] }).items,
    ).toHaveLength(5);
    expect(servicesUsed).toBe(0);
  });

  it('trim list_clinic_services theo budget còn lại', () => {
    const { view, servicesUsed } = trimToolResultForSynthesis(
      {
        subQueryId: 'q1',
        tool: 'list_clinic_services',
        args: {},
        result: {
          ok: true,
          tool: 'list_clinic_services',
          data: {
            clinic: clinic('c1'),
            items: [1, 2, 3, 4, 5].map(service),
            total: 5,
            page: 1,
            limit: 100,
            total_pages: 1,
          },
          error: null,
        },
      },
      3,
    );

    expect((view.data as { items: unknown[] }).items).toHaveLength(3);
    expect(servicesUsed).toBe(3);
  });

  it('buildSynthesizerPrompt chia sẻ tổng budget 10 dịch vụ giữa các tool', () => {
    // recommend dùng 6 dịch vụ (3 match × 2) → search_services chỉ còn 4 item.
    const input: SynthesizerInput = {
      message: 'Mèo bị nôn, giá tiêm phòng bao nhiêu?',
      history: [
        {
          role: 'user',
          content: 'Xin chào',
          at: '2026-01-01T00:00:00.000Z',
        },
        {
          role: 'assistant',
          content: 'Chào bạn!',
          at: '2026-01-01T00:00:01.000Z',
        },
      ],
      state: {
        ...createEmptySessionState(),
        last_clinics: [{ id: 'c0', name: 'Clinic c0' }],
        last_clinic_id: 'c0',
      },
      clarification: null,
      toolResults: [recommendRecord(4, 2), searchServicesRecord(8)],
      degraded: true,
    };

    const prompt = buildSynthesizerPrompt(input);
    const resultsJson = prompt
      .split('<tool_results>')[1]!
      .split('</tool_results>')[0]!
      .trim();
    const parsed = JSON.parse(resultsJson) as Array<{
      tool: string;
      data: { matches?: Array<{ matched_services: unknown[] }>; items?: unknown[] };
    }>;

    const recommendServices = parsed[0]!.data.matches!.reduce(
      (sum, match) => sum + match.matched_services.length,
      0,
    );
    const searchServices = parsed[1]!.data.items!.length;

    expect(recommendServices).toBe(6);
    expect(searchServices).toBe(4);
    expect(recommendServices + searchServices).toBe(10);
    expect(prompt).toContain('Người dùng: Xin chào');
    expect(prompt).toContain('Trợ lý: Chào bạn!');
    expect(prompt).toContain('"last_clinic_id":"c0"');
    expect(prompt).toContain(input.message);
    expect(prompt).toContain('null (không có)');
    expect(prompt).toContain('Ghi chú nội bộ');
    expect(prompt).toContain('100.000 ₫');
    expect(prompt).not.toContain('"price":"100000.00"');
  });

  it('hiển thị clarification và không có ghi chú degraded khi không degraded', () => {
    const prompt = buildSynthesizerPrompt({
      message: 'Phòng đó có dịch vụ gì?',
      history: [],
      state: createEmptySessionState(),
      clarification: { question: 'Bạn cho biết phòng khám nào nhé?', missing: [] },
      toolResults: [],
      degraded: false,
    });

    expect(prompt).toContain('Bạn cho biết phòng khám nào nhé?');
    expect(prompt).toContain('(chưa có)');
    expect(prompt).not.toContain('Ghi chú nội bộ');
  });
});
