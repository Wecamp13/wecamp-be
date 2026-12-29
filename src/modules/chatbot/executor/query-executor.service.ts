import { Injectable, Logger } from '@nestjs/common';
import {
  CHATBOT_MAX_SUB_QUERIES,
  TOOL_EXECUTION_CONCURRENCY,
  TOOL_EXECUTION_TIMEOUT_MS,
} from '../chatbot.constants.js';
import type { PlannedSubQuery } from '../planner/planner.schemas.js';
import { localizeChatText } from '../utils/language.util.js';
import { ToolRegistry } from './tool.registry.js';
import {
  failResult,
  type AnyChatbotTool,
  type ToolContext,
  type ToolName,
  type ToolResult,
} from './tool.types.js';

export interface ToolExecutionRecord {
  subQueryId: string;
  tool: string;
  /** Tham số đã được Zod parse (hoặc tham số gốc nếu parse lỗi). */
  args: unknown;
  result: ToolResult;
}

export interface QueryExecutionOutcome {
  results: ToolExecutionRecord[];
  toolsUsed: ToolName[];
  hadErrors: boolean;
}

interface PreparedSubQuery {
  subQuery: PlannedSubQuery;
  tool: AnyChatbotTool;
}

/**
 * Thực thi các truy vấn con do Planner tách ra:
 * - chỉ chạy tool nằm trong allowlist (ToolRegistry), bỏ qua tên lạ;
 * - chống trùng (cùng tool + cùng tham số);
 * - validate tham số bằng Zod của tool, sai → trả tool result lỗi cho Synthesizer;
 * - chạy song song có giới hạn concurrency, timeout từng tool;
 * - lỗi/timeout của một tool không làm hỏng các tool khác.
 */
@Injectable()
export class QueryExecutorService {
  private readonly logger = new Logger(QueryExecutorService.name);

  constructor(private readonly toolRegistry: ToolRegistry) {}

  async execute(
    subQueries: readonly PlannedSubQuery[],
    context: ToolContext,
  ): Promise<QueryExecutionOutcome> {
    const prepared: PreparedSubQuery[] = [];
    const seenKeys = new Set<string>();

    for (const subQuery of subQueries.slice(0, CHATBOT_MAX_SUB_QUERIES)) {
      const tool = this.toolRegistry.get(subQuery.tool);

      if (!tool) {
        this.logger.warn(
          `Bỏ qua tool không nằm trong allowlist: ${String(subQuery.tool)}`,
        );
        continue;
      }

      const dedupeKey = `${tool.name}:${stableStringify(subQuery.args ?? {})}`;

      if (seenKeys.has(dedupeKey)) {
        continue;
      }

      seenKeys.add(dedupeKey);
      prepared.push({ subQuery, tool });
    }

    const records = await mapWithConcurrency(
      prepared,
      TOOL_EXECUTION_CONCURRENCY,
      async ({ subQuery, tool }) => this.executeOne(subQuery, tool, context),
    );

    const toolsUsed = Array.from(new Set(prepared.map(({ tool }) => tool.name)));

    return {
      results: records,
      toolsUsed,
      hadErrors: records.some((record) => !record.result.ok),
    };
  }

  private async executeOne(
    subQuery: PlannedSubQuery,
    tool: AnyChatbotTool,
    context: ToolContext,
  ): Promise<ToolExecutionRecord> {
    const parsed = tool.argsSchema.safeParse(subQuery.args ?? {});

    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => {
          const path = issue.path.join('.') || 'args';
          return `${path}: ${issue.message}`;
        })
        .join('; ');

      this.logger.warn(
        `Tham số không hợp lệ cho tool ${tool.name} (${subQuery.id}): ${details}`,
      );

      return {
        subQueryId: subQuery.id,
        tool: tool.name,
        args: subQuery.args,
        result: failResult(
          tool.name,
          localizeChatText(
            context.language,
            `Tham số không hợp lệ (${details}).`,
            `Invalid arguments (${details}).`,
          ),
        ),
      };
    }

    const result = await this.executeWithTimeout(
      tool,
      parsed.data,
      context,
    );

    return {
      subQueryId: subQuery.id,
      tool: tool.name,
      args: parsed.data,
      result,
    };
  }

  private executeWithTimeout(
    tool: AnyChatbotTool,
    args: unknown,
    context: ToolContext,
  ): Promise<ToolResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<ToolResult>((resolve) => {
      timer = setTimeout(() => {
        resolve(
          failResult(
            tool.name,
            localizeChatText(
              context.language,
              `Tool ${tool.name} quá thời gian xử lý (${TOOL_EXECUTION_TIMEOUT_MS}ms).`,
              `Tool ${tool.name} timed out after ${TOOL_EXECUTION_TIMEOUT_MS}ms.`,
            ),
          ),
        );
      }, TOOL_EXECUTION_TIMEOUT_MS);

      timer.unref?.();
    });

    const execution = tool.execute(args, context).catch((error: unknown) => {
      this.logger.error(
        `Tool ${tool.name} thực thi thất bại: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack : undefined,
      );

      return failResult(
        tool.name,
        localizeChatText(
          context.language,
          `Tool ${tool.name} thực thi thất bại.`,
          `Tool ${tool.name} execution failed.`,
        ),
      );
    });

    return Promise.race([execution, timeout]).finally(() => {
      if (timer) {
        clearTimeout(timer);
      }
    });
  }
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const results: R[] = [];
  const runnerCount = Math.min(Math.max(1, concurrency), items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: runnerCount }, async () => {
    while (true) {
      const currentIndex = nextIndex;

      if (currentIndex >= items.length) {
        return;
      }

      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  });

  await Promise.all(runners);

  return results;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, sortValue(nested)]),
    );
  }

  return value;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(sortValue(value));
}
