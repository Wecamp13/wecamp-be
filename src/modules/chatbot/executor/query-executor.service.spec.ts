import { vi } from 'vitest';
import { z } from 'zod';
import {
  CHATBOT_MAX_SUB_QUERIES,
  TOOL_EXECUTION_CONCURRENCY,
  TOOL_EXECUTION_TIMEOUT_MS,
} from '../chatbot.constants.js';
import type { PlannedSubQuery } from '../planner/planner.schemas.js';
import { createEmptySessionState } from '../session/session.types.js';
import { QueryExecutorService } from './query-executor.service.js';
import type { ToolRegistry } from './tool.registry.js';
import {
  okResult,
  failResult,
  type AnyChatbotTool,
  type ToolContext,
  type ToolName,
} from './tool.types.js';

const context: ToolContext = {
  sessionId: 'session-1',
  state: createEmptySessionState(),
};

const argsSchema = z.object({
  value: z.string().trim().min(1).nullish(),
  symptoms: z.array(z.string()).optional(),
});

function makeTool(
  name: ToolName,
  execute: AnyChatbotTool['execute'],
  schema: z.ZodTypeAny = argsSchema,
): AnyChatbotTool {
  return {
    name,
    description: `Tool ${name}`,
    argsSchema: schema,
    execute,
  };
}

function subQuery(
  tool: string,
  args: unknown,
  id = `q-${tool}`,
): PlannedSubQuery {
  return { id, tool, args } as PlannedSubQuery;
}

function buildExecutor(tools: AnyChatbotTool[]): QueryExecutorService {
  const registry = {
    get: (name: string) => tools.find((tool) => tool.name === name),
  };

  return new QueryExecutorService(registry as unknown as ToolRegistry);
}

describe('QueryExecutorService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('chỉ chạy tool trong allowlist, bỏ qua tên lạ và không đưa vào tools_used', async () => {
    const execute = vi.fn().mockResolvedValue(okResult('search_clinics', {}));
    const executor = buildExecutor([makeTool('search_clinics', execute)]);

    const outcome = await executor.execute(
      [
        subQuery('search_clinics', { value: 'a' }, 'q1'),
        subQuery('drop_database', { value: 'x' }, 'q2'),
      ],
      context,
    );

    expect(execute).toHaveBeenCalledTimes(1);
    expect(outcome.results).toHaveLength(1);
    expect(outcome.results[0]).toMatchObject({
      subQueryId: 'q1',
      tool: 'search_clinics',
      result: { ok: true, data: {} },
    });
    expect(outcome.toolsUsed).toEqual(['search_clinics']);
    expect(outcome.hadErrors).toBe(false);
  });

  it('chống trùng theo tool + args (không phụ thuộc thứ tự key)', async () => {
    const execute = vi.fn().mockResolvedValue(okResult('search_services', {}));
    const executor = buildExecutor([makeTool('search_services', execute)]);

    const outcome = await executor.execute(
      [
        subQuery('search_services', { value: 'a', symptoms: [] }, 'q1'),
        subQuery('search_services', { symptoms: [], value: 'a' }, 'q2'),
        subQuery('search_services', { value: 'b', symptoms: [] }, 'q3'),
      ],
      context,
    );

    expect(execute).toHaveBeenCalledTimes(2);
    expect(outcome.results.map((record) => record.subQueryId)).toEqual([
      'q1',
      'q3',
    ]);
    expect(outcome.toolsUsed).toEqual(['search_services']);
  });

  it('validate args bằng Zod: sai args → tool result lỗi, không gọi execute', async () => {
    const execute = vi.fn();
    const executor = buildExecutor([makeTool('search_clinics', execute)]);

    const outcome = await executor.execute(
      [subQuery('search_clinics', { value: '   ' }, 'q1')],
      context,
    );

    expect(execute).not.toHaveBeenCalled();
    expect(outcome.hadErrors).toBe(true);
    expect(outcome.toolsUsed).toEqual(['search_clinics']);
    expect(outcome.results[0]!.result.ok).toBe(false);
    expect(outcome.results[0]!.result.tool).toBe('search_clinics');
    expect(outcome.results[0]!.result.error).toContain('Tham số không hợp lệ');
    expect(outcome.results[0]!.result.error).toContain('value');
  });

  it('trả lỗi validate args bằng tiếng Anh khi context.language = en', async () => {
    const execute = vi.fn();
    const executor = buildExecutor([makeTool('search_clinics', execute)]);

    const outcome = await executor.execute(
      [subQuery('search_clinics', { value: '   ' }, 'q1')],
      { ...context, language: 'en' },
    );

    expect(execute).not.toHaveBeenCalled();
    expect(outcome.results[0]!.result.error).toContain('Invalid arguments');
    expect(outcome.results[0]!.result.error).toContain('value');
  });

  it('record.args là dữ liệu đã parse (bỏ key lạ, trim string)', async () => {
    const execute = vi
      .fn()
      .mockResolvedValue(okResult('search_clinics', { items: [] }));
    const executor = buildExecutor([makeTool('search_clinics', execute)]);

    const outcome = await executor.execute(
      [subQuery('search_clinics', { value: '  abc  ', extra: 'ignored' }, 'q1')],
      context,
    );

    expect(execute).toHaveBeenCalledWith({ value: 'abc' }, context);
    expect(outcome.results[0]!.args).toEqual({ value: 'abc' });
  });

  it('giới hạn tối đa 5 sub-query mỗi lượt', async () => {
    const execute = vi.fn().mockResolvedValue(okResult('search_clinics', {}));
    const executor = buildExecutor([makeTool('search_clinics', execute)]);
    const queries = Array.from({ length: CHATBOT_MAX_SUB_QUERIES + 2 }, (_, i) =>
      subQuery('search_clinics', { value: `v${i}` }, `q${i}`),
    );

    const outcome = await executor.execute(queries, context);

    expect(execute).toHaveBeenCalledTimes(CHATBOT_MAX_SUB_QUERIES);
    expect(outcome.results).toHaveLength(CHATBOT_MAX_SUB_QUERIES);
  });

  it('chạy song song nhưng giới hạn concurrency = 3', async () => {
    let active = 0;
    let maxActive = 0;
    const pending: Array<() => void> = [];

    const execute = vi.fn(
      (_args: unknown, _ctx: ToolContext) =>
        new Promise((resolve) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          pending.push(() => {
            active -= 1;
            resolve(okResult('search_clinics', {}));
          });
        }),
    );
    const executor = buildExecutor([
      makeTool('search_clinics', execute as unknown as AnyChatbotTool['execute']),
    ]);

    const promise = executor.execute(
      Array.from({ length: 5 }, (_, i) =>
        subQuery('search_clinics', { value: `v${i}` }, `q${i}`),
      ),
      context,
    );

    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(3));
    expect(active).toBe(3);
    expect(maxActive).toBe(TOOL_EXECUTION_CONCURRENCY);

    pending.shift()!();
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(4));
    expect(active).toBe(3);

    pending.shift()!();
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(5));

    while (pending.length > 0) {
      pending.shift()!();
      await Promise.resolve();
    }

    const outcome = await promise;
    expect(outcome.results).toHaveLength(5);
    expect(maxActive).toBe(3);
    expect(outcome.results.map((record) => record.subQueryId)).toEqual([
      'q0',
      'q1',
      'q2',
      'q3',
      'q4',
    ]);
  });

  it('tool throw → trả ok=false an toàn, các tool khác vẫn chạy', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('ECONNREFUSED secret'));
    const healthy = vi
      .fn()
      .mockResolvedValue(okResult('search_services', { items: [1] }));
    const executor = buildExecutor([
      makeTool('search_clinics', failing),
      makeTool('search_services', healthy),
    ]);

    const outcome = await executor.execute(
      [
        subQuery('search_clinics', { value: 'a' }, 'q1'),
        subQuery('search_services', { value: 'b' }, 'q2'),
      ],
      context,
    );

    expect(outcome.hadErrors).toBe(true);
    expect(outcome.results[0]!.result).toEqual({
      ok: false,
      tool: 'search_clinics',
      data: null,
      error: 'Tool search_clinics thực thi thất bại.',
    });
    expect(outcome.results[1]!.result).toEqual({
      ok: true,
      tool: 'search_services',
      data: { items: [1] },
      error: null,
    });
  });

  it('tool treo quá timeout → trả ok=false quá thời gian, không treo cả lượt', async () => {
    vi.useFakeTimers();
    const never = vi.fn(() => new Promise(() => undefined));
    const healthy = vi
      .fn()
      .mockResolvedValue(okResult('search_services', { items: [] }));
    const executor = buildExecutor([
      makeTool('search_clinics', never as unknown as AnyChatbotTool['execute']),
      makeTool('search_services', healthy),
    ]);

    const promise = executor.execute(
      [
        subQuery('search_clinics', { value: 'a' }, 'q1'),
        subQuery('search_services', { value: 'b' }, 'q2'),
      ],
      context,
    );

    await vi.advanceTimersByTimeAsync(TOOL_EXECUTION_TIMEOUT_MS);
    const outcome = await promise;

    expect(outcome.hadErrors).toBe(true);
    expect(outcome.results[0]!.result).toEqual(
      failResult(
        'search_clinics',
        `Tool search_clinics quá thời gian xử lý (${TOOL_EXECUTION_TIMEOUT_MS}ms).`,
      ),
    );
    expect(outcome.results[1]!.result.ok).toBe(true);
  });

  it('sub_queries rỗng → kết quả rỗng, không lỗi', async () => {
    const executor = buildExecutor([]);
    const outcome = await executor.execute([], context);

    expect(outcome).toEqual({ results: [], toolsUsed: [], hadErrors: false });
  });
});
