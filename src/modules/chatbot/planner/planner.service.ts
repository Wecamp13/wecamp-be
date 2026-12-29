import { Injectable, Logger } from '@nestjs/common';
import { AiService, AiOutputError } from '@nestjs/ai';
import {
  CHATBOT_MAX_SUB_QUERIES,
  PLANNER_MAX_OUTPUT_TOKENS,
  PLANNER_MODEL,
} from '../chatbot.constants.js';
import { ToolRegistry } from '../executor/tool.registry.js';
import type {
  ChatHistoryMessage,
  ChatSessionState,
} from '../session/session.types.js';
import type { ChatLanguage } from '../utils/language.util.js';
import {
  buildPlannerInstructions,
  buildPlannerPrompt,
  buildPlannerRepairPrompt,
} from './planner.prompt.js';
import {
  PlannerOutputSchema,
  type PlannerClarification,
  type PlannerOutput,
  type PlannedSubQuery,
} from './planner.schemas.js';
import { planWithRules } from './rule-based-planner.js';

export interface PlannerInput {
  message: string;
  history: readonly ChatHistoryMessage[];
  state: ChatSessionState;
  /** Ngôn ngữ ưu tiên cho clarification.question. */
  language?: ChatLanguage;
}

export interface PlannerResult {
  subQueries: PlannedSubQuery[];
  clarification: PlannerClarification | null;
  /** true khi Planner phải dùng rule-based fallback (Groq lỗi/timeout/output hỏng). */
  degraded: boolean;
}

/**
 * Planner: gọi Groq (qua @nestjs/ai generateObject + Zod schema) để tách câu
 * hỏi thành các sub-query, mỗi sub-query chọn 1 tool + args.
 *
 * - Output không khớp schema → gọi Groq sửa tối đa 1 lần kèm lỗi validate.
 * - Vẫn lỗi / model lỗi / timeout → fallback rule-based để pipeline vẫn chạy
 *   tool thật; meta.degraded = true.
 * - Có clarification → bỏ sub_queries, chỉ hỏi lại người dùng.
 */
@Injectable()
export class PlannerService {
  private readonly logger = new Logger(PlannerService.name);

  constructor(
    private readonly ai: AiService,
    private readonly toolRegistry: ToolRegistry,
  ) {}

  async plan(input: PlannerInput): Promise<PlannerResult> {
    const instructions = buildPlannerInstructions(this.toolRegistry.list());
    const basePrompt = buildPlannerPrompt(input);

    try {
      const output = await this.generatePlan(instructions, basePrompt);
      return this.toResult(output);
    } catch (error) {
      if (error instanceof AiOutputError) {
        this.logger.warn(
          `Planner output không hợp lệ, thử sửa 1 lần: ${error.message}`,
        );

        try {
          const repaired = await this.generatePlan(
            instructions,
            buildPlannerRepairPrompt({
              originalPrompt: basePrompt,
              errorMessage: error.message,
              previousOutput: error.text,
            }),
          );

          return this.toResult(repaired);
        } catch (repairError) {
          this.logger.warn(
            `Planner sửa lỗi thất bại, dùng rule-based fallback: ${describeError(repairError)}`,
          );

          return this.fallback(input);
        }
      }

      this.logger.warn(
        `Planner lỗi, dùng rule-based fallback: ${describeError(error)}`,
      );

      return this.fallback(input);
    }
  }

  private async generatePlan(
    instructions: string,
    prompt: string,
  ): Promise<PlannerOutput> {
    const result = await this.ai.generateObject({
      model: PLANNER_MODEL,
      label: 'chatbot-planner',
      schema: PlannerOutputSchema,
      schemaName: 'ChatbotPlan',
      schemaDescription:
        'Kế hoạch tách câu hỏi người dùng thành các truy vấn con, mỗi truy vấn gọi một tool phòng khám thú y',
      instructions,
      prompt,
      maxOutputTokens: PLANNER_MAX_OUTPUT_TOKENS,
      temperature: 0.1,
    });

    const parsed = PlannerOutputSchema.safeParse(result.object);

    if (!parsed.success) {
      throw new AiOutputError(
        `Output không khớp schema Planner: ${parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
          .join('; ')}`,
        typeof result.object === 'string'
          ? result.object
          : JSON.stringify(result.object ?? null),
      );
    }

    this.logger.debug(
      `Planner xong: tokens=${result.usage?.inputTokens ?? 0}/${
        result.usage?.outputTokens ?? 0
      } sub_queries=${parsed.data.sub_queries.length} clarification=${
        parsed.data.clarification ? 'yes' : 'no'
      }`,
    );

    return parsed.data;
  }

  private toResult(output: PlannerOutput): PlannerResult {
    const clarificationQuestion = output.clarification?.question?.trim();

    // Có clarification → chỉ hỏi lại, bỏ sub_queries.
    if (clarificationQuestion) {
      const missing = Array.from(
        new Set(
          (output.clarification?.missing ?? [])
            .map((item) => item.trim())
            .filter((item) => item.length > 0),
        ),
      );

      return {
        subQueries: [],
        clarification: { question: clarificationQuestion, missing },
        degraded: false,
      };
    }

    const subQueries: PlannedSubQuery[] = [];
    const usedIds = new Set<string>();

    for (const [index, subQuery] of output.sub_queries
      .slice(0, CHATBOT_MAX_SUB_QUERIES)
      .entries()) {
      let id = subQuery.id.trim() || `q${index + 1}`;

      if (usedIds.has(id)) {
        id = `${id}-${index + 1}`;
      }

      usedIds.add(id);
      subQueries.push({ ...subQuery, id });
    }

    return { subQueries, clarification: null, degraded: false };
  }

  private fallback(input: PlannerInput): PlannerResult {
    const { subQueries, clarification } = planWithRules({
      message: input.message,
      state: input.state,
    });

    return { subQueries, clarification, degraded: true };
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}
