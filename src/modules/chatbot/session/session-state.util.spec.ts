import { CHATBOT_MAX_LAST_CLINICS } from '../chatbot.constants.js';
import type { ToolExecutionRecord } from '../executor/query-executor.service.js';
import type { ToolName } from '../executor/tool.types.js';
import {
  createEmptySessionState,
  type ChatSessionState,
} from './session.types.js';
import { updateSessionState } from './session-state.util.js';

function okRecord(
  tool: ToolName,
  data: unknown,
  args: Record<string, unknown> = {},
  id = 'q1',
): ToolExecutionRecord {
  return {
    subQueryId: id,
    tool,
    args,
    result: { ok: true, tool, data, error: null } as ToolExecutionRecord['result'],
  };
}

function failedRecord(tool: ToolName, args: Record<string, unknown> = {}): ToolExecutionRecord {
  return {
    subQueryId: 'q-err',
    tool,
    args,
    result: {
      ok: false,
      tool,
      data: null,
      error: 'lỗi',
    } as ToolExecutionRecord['result'],
  };
}

function clinicRef(id: string, name = `Clinic ${id}`) {
  return { id, name };
}

describe('updateSessionState', () => {
  it('lấy phòng khám từ recommend_clinics (ưu tiên đầu), search_services, search_clinics và set last_clinic_id = đầu tiên', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [clinicRef('old-1'), clinicRef('old-2')],
      last_clinic_id: 'old-1',
    };

    const next = updateSessionState(state, {
      clarification: null,
      results: [
        okRecord('recommend_clinics', {
          matches: [
            { clinic: clinicRef('rec-1') },
            { clinic: clinicRef('rec-2') },
          ],
        }),
        okRecord('search_services', {
          items: [{ clinic: clinicRef('svc-1') }, { clinic: clinicRef('rec-1') }],
        }),
        okRecord('search_clinics', {
          items: [clinicRef('list-1')],
        }),
      ],
    });

    expect(next.last_clinics).toEqual([
      clinicRef('rec-1'),
      clinicRef('rec-2'),
      clinicRef('svc-1'),
      clinicRef('list-1'),
      clinicRef('old-1'),
    ]);
    expect(next.last_clinics).toHaveLength(CHATBOT_MAX_LAST_CLINICS);
    expect(next.last_clinic_id).toBe('rec-1');
  });

  it('get_clinic_details / list_clinic_services đưa clinic đó lên đầu và lưu last_clinic_id', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [clinicRef('old-1')],
      last_clinic_id: 'old-1',
    };

    const detailNext = updateSessionState(state, {
      clarification: null,
      results: [okRecord('get_clinic_details', clinicRef('detail-1'))],
    });
    expect(detailNext.last_clinics).toEqual([
      clinicRef('detail-1'),
      clinicRef('old-1'),
    ]);
    expect(detailNext.last_clinic_id).toBe('detail-1');

    const listNext = updateSessionState(state, {
      clarification: null,
      results: [
        okRecord('list_clinic_services', { clinic: clinicRef('list-1') }),
      ],
    });
    expect(listNext.last_clinics[0]).toEqual(clinicRef('list-1'));
    expect(listNext.last_clinic_id).toBe('list-1');
  });

  it('bỏ qua tool lỗi, giữ last_clinic_id cũ nếu còn trong danh sách, ngược lại null', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [clinicRef('old-1')],
      last_clinic_id: 'old-1',
    };

    const kept = updateSessionState(state, {
      clarification: null,
      results: [failedRecord('get_clinic_details')],
    });
    expect(kept.last_clinics).toEqual([clinicRef('old-1')]);
    expect(kept.last_clinic_id).toBe('old-1');

    const stateWithMany = {
      ...createEmptySessionState(),
      last_clinics: [
        clinicRef('old-1'),
        clinicRef('old-2'),
        clinicRef('old-3'),
        clinicRef('old-4'),
        clinicRef('old-5'),
      ],
      last_clinic_id: 'old-5',
    };
    const pushedOut = updateSessionState(stateWithMany, {
      clarification: null,
      results: [okRecord('search_clinics', { items: [clinicRef('new-1')] })],
    });
    expect(pushedOut.last_clinics).toHaveLength(CHATBOT_MAX_LAST_CLINICS);
    expect(pushedOut.last_clinics.map((clinic) => clinic.id)).toEqual([
      'new-1',
      'old-1',
      'old-2',
      'old-3',
      'old-4',
    ]);
    // old-5 bị đẩy ra khỏi last_clinics → last_clinic_id không còn hợp lệ.
    expect(pushedOut.last_clinic_id).toBe('new-1');

    const stateOnlyOld = {
      ...createEmptySessionState(),
      last_clinics: [],
      last_clinic_id: 'ghost',
    };
    const cleared = updateSessionState(stateOnlyOld, {
      clarification: null,
      results: [],
    });
    expect(cleared.last_clinic_id).toBeNull();
  });

  it('không có clinic mới và clinic cũ vẫn còn → giữ nguyên last_clinic_id', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [clinicRef('old-1')],
      last_clinic_id: 'old-1',
    };

    const next = updateSessionState(state, {
      clarification: null,
      results: [failedRecord('search_clinics')],
    });

    expect(next.last_clinic_id).toBe('old-1');
  });

  it('cập nhật last_filters từ args khi có city/species rõ ràng, giữ lại giá trị cũ khi null/unknown', () => {
    const state: ChatSessionState = {
      ...createEmptySessionState(),
      last_filters: { city: 'Ho Chi Minh City', species: 'dog' },
    };

    const updated = updateSessionState(state, {
      clarification: null,
      results: [
        okRecord('search_services', { items: [] }, {
          city: ' Hà Nội ',
          species: 'cat',
        }),
      ],
    });
    expect(updated.last_filters).toEqual({
      city: 'Hà Nội',
      species: 'cat',
    });

    const preserved = updateSessionState(updated, {
      clarification: null,
      results: [
        okRecord('recommend_clinics', { matches: [] }, {
          city: null,
          species: 'unknown',
        }),
        okRecord('search_clinics', { items: [] }, { city: '   ' }),
      ],
    });
    expect(preserved.last_filters).toEqual({
      city: 'Hà Nội',
      species: 'cat',
    });
  });

  it('lưu pending_clarification khi Planner hỏi lại và xoá khi lượt sau xử lý xong', () => {
    const state = createEmptySessionState();

    const asked = updateSessionState(state, {
      clarification: {
        question: 'Bạn muốn tìm phòng khám ở thành phố nào?',
        missing: ['city'],
      },
      results: [],
    });
    expect(asked.pending_clarification).toEqual({
      question: 'Bạn muốn tìm phòng khám ở thành phố nào?',
      missing: ['city'],
    });

    const resolved = updateSessionState(asked, {
      clarification: null,
      results: [okRecord('search_clinics', { items: [clinicRef('c1')] }, { city: 'Hà Nội' })],
    });
    expect(resolved.pending_clarification).toBeNull();
    expect(resolved.last_filters.city).toBe('Hà Nội');
  });

  it('không mutate state đầu vào', () => {
    const state: ChatSessionState = {
      ...createEmptySessionState(),
      last_clinics: [clinicRef('old-1')],
      last_clinic_id: 'old-1',
      last_filters: { city: 'Hà Nội', species: 'dog' },
    };
    const snapshot = structuredClone(state);

    const next = updateSessionState(state, {
      clarification: { question: 'Hỏi lại', missing: ['x'] },
      results: [
        okRecord('search_clinics', { items: [clinicRef('new-1')] }, { city: 'Đà Nẵng' }),
      ],
    });

    expect(state).toEqual(snapshot);
    expect(next).not.toBe(state);
    expect(next.last_clinics).not.toBe(state.last_clinics);
    expect(next.last_filters).not.toBe(state.last_filters);
  });
});
