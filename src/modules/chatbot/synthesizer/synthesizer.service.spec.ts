import type { AiService } from '@nestjs/ai';
import { vi } from 'vitest';
import {
  SYNTHESIZER_MAX_OUTPUT_TOKENS,
  SYNTHESIZER_MODEL,
} from '../chatbot.constants.js';
import { createEmptySessionState } from '../session/session.types.js';
import { SynthesizerService } from './synthesizer.service.js';

describe('SynthesizerService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gọi generateText với model mặc định, maxOutputTokens 800 và trim câu trả lời', async () => {
    const generateText = vi
      .fn()
      .mockResolvedValue({ text: '  Xin chào! Mình có thể giúp gì?  \n' });
    const service = new SynthesizerService({
      generateText,
    } as unknown as AiService);

    const reply = await service.synthesize({
      message: 'Xin chào',
      history: [],
      state: createEmptySessionState(),
      clarification: null,
      toolResults: [],
      degraded: false,
    });

    expect(generateText).toHaveBeenCalledTimes(1);
    const call = generateText.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.model).toBe(SYNTHESIZER_MODEL);
    expect(call.maxOutputTokens).toBe(SYNTHESIZER_MAX_OUTPUT_TOKENS);
    expect(call.temperature).toBeLessThanOrEqual(0.3);
    expect(call.instructions).toContain('trợ lý ảo');
    expect(call.prompt).toContain('Xin chào');
    expect(reply).toBe('Xin chào! Mình có thể giúp gì?');
  });

  it('chuẩn hoá markdown trước khi trả về client', async () => {
    const generateText = vi.fn().mockResolvedValue({
      text: '```markdown\n**Clinic A** phù hợp\n\n• Giá: 200.000 ₫  \n```',
    });
    const service = new SynthesizerService({
      generateText,
    } as unknown as AiService);

    const reply = await service.synthesize({
      message: 'Giá khám?',
      history: [],
      state: createEmptySessionState(),
      clarification: null,
      toolResults: [],
      degraded: false,
    });

    expect(reply).toBe('**Clinic A** phù hợp\n\n- Giá: 200.000 ₫');
  });

  it('ném lỗi khi model trả về rỗng để service trả 503 thay vì câu trả lời trống', async () => {
    const service = new SynthesizerService({
      generateText: vi.fn().mockResolvedValue({ text: '   \n' }),
    } as unknown as AiService);

    await expect(
      service.synthesize({
        message: 'Xin chào',
        history: [],
        state: createEmptySessionState(),
        clarification: null,
        toolResults: [],
        degraded: false,
      }),
    ).rejects.toThrow('rỗng');
  });

  it('ném lại lỗi của AiService để ChatbotService xử lý', async () => {
    const service = new SynthesizerService({
      generateText: vi.fn().mockRejectedValue(new Error('Groq timeout')),
    } as unknown as AiService);

    await expect(
      service.synthesize({
        message: 'Giá tiêm phòng?',
        history: [],
        state: createEmptySessionState(),
        clarification: null,
        toolResults: [],
        degraded: false,
      }),
    ).rejects.toThrow('Groq timeout');
  });
});
