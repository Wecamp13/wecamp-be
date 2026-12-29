import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '@nestjs/ai';
import {
  SYNTHESIZER_MAX_OUTPUT_TOKENS,
  SYNTHESIZER_MODEL,
} from '../chatbot.constants.js';
import { normalizeAssistantMarkdown } from './markdown-normalizer.js';
import {
  buildSynthesizerInstructions,
  buildSynthesizerPrompt,
  type SynthesizerInput,
} from './synthesizer.prompt.js';

/**
 * Synthesizer: gọi Groq lần cuối để biến kết quả tool + ngữ cảnh thành câu trả
 * lời tự nhiên cho người dùng. Không gọi tool, không truy cập DB.
 */
@Injectable()
export class SynthesizerService {
  private readonly logger = new Logger(SynthesizerService.name);

  constructor(private readonly ai: AiService) {}

  async synthesize(input: SynthesizerInput): Promise<string> {
    const { text, usage } = await this.ai.generateText({
      model: SYNTHESIZER_MODEL,
      label: 'chatbot-synthesizer',
      instructions: buildSynthesizerInstructions(input.language),
      prompt: buildSynthesizerPrompt(input),
      maxOutputTokens: SYNTHESIZER_MAX_OUTPUT_TOKENS,
      temperature: 0.2,
    });

    this.logger.debug(
      `Synthesizer xong: tokens=${usage?.inputTokens ?? 0}/${
        usage?.outputTokens ?? 0
      }`,
    );

    const reply = normalizeAssistantMarkdown(text);

    if (!reply) {
      this.logger.warn('Synthesizer trả về nội dung rỗng.');
      throw new Error('Synthesizer trả về nội dung rỗng.');
    }

    return reply;
  }
}
