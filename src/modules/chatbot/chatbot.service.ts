import {
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CHATBOT_MESSAGES,
  CHATBOT_SESSION_VERSION,
  PLANNER_HISTORY_MAX_MESSAGES,
  PLANNER_HISTORY_MAX_TOKENS,
  SYNTHESIZER_HISTORY_MAX_MESSAGES,
  SYNTHESIZER_HISTORY_MAX_TOKENS,
} from './chatbot.constants.js';
import type {
  ChatRecommendationDto,
  ChatResponseDto,
} from './dto/chat-response.dto.js';
import type { ChatRequestDto } from './dto/chat-request.dto.js';
import {
  QueryExecutorService,
  type QueryExecutionOutcome,
  type ToolExecutionRecord,
} from './executor/query-executor.service.js';
import { PlannerService, type PlannerResult } from './planner/planner.service.js';
import type { ClinicRecommendationResult } from './recommendation/clinic-recommendation.service.js';
import { ChatSessionService } from './session/chat-session.service.js';
import {
  appendHistoryTurn,
  selectHistoryWindow,
} from './session/session-history.util.js';
import { updateSessionState } from './session/session-state.util.js';
import type { ChatSession } from './session/session.types.js';
import { SynthesizerService } from './synthesizer/synthesizer.service.js';
import {
  resolveChatLanguage,
  type ChatLanguage,
} from './utils/language.util.js';

/**
 * Ghép card gợi ý phòng khám từ kết quả tool recommend_clinics (chỉ khi
 * result.ok). Không lấy từ nguồn nào khác, không tự bịa; trùng clinic giữ card
 * đầu tiên.
 */
export function buildRecommendationCards(
  results: readonly ToolExecutionRecord[],
): ChatRecommendationDto[] {
  const cards: ChatRecommendationDto[] = [];
  const seenClinicIds = new Set<string>();

  for (const record of results) {
    if (!record.result.ok || record.result.tool !== 'recommend_clinics') {
      continue;
    }

    const data = record.result.data as ClinicRecommendationResult | null;

    if (!data) {
      continue;
    }

    for (const match of data.matches) {
      if (seenClinicIds.has(match.clinic.id)) {
        continue;
      }

      seenClinicIds.add(match.clinic.id);
      cards.push({
        clinic: {
          id: match.clinic.id,
          name: match.clinic.name,
          description: match.clinic.description,
          address: match.clinic.address,
          city: match.clinic.city,
          phone: match.clinic.phone,
          email: match.clinic.email,
          logo_url: match.clinic.logo_url,
        },
        services: match.matched_services.map((service) => ({
          id: service.id,
          name: service.name,
          description: service.description,
          symptoms: service.symptoms ?? null,
          price: service.price,
          duration_minutes: service.duration_minutes,
        })),
        reasons: [...match.reasons],
        score: match.score,
        matched_on: match.matched_on,
      });
    }
  }

  return cards;
}

@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly sessionService: ChatSessionService,
    private readonly planner: PlannerService,
    private readonly executor: QueryExecutorService,
    private readonly synthesizer: SynthesizerService,
  ) {}

  async chat(dto: ChatRequestDto): Promise<ChatResponseDto> {
    if (!this.isEnabled()) {
      throw new ServiceUnavailableException(CHATBOT_MESSAGES.disabled);
    }

    const sessionId = dto.session_id ?? this.sessionService.createSessionId();
    const lockToken = await this.sessionService.acquireLock(sessionId);

    if (!lockToken) {
      throw new ConflictException(CHATBOT_MESSAGES.busy);
    }

    const message = dto.message.trim();
    const language = resolveChatLanguage(message, dto.locale);

    try {
      return await this.processChat(sessionId, message, language);
    } finally {
      await this.sessionService
        .releaseLock(sessionId, lockToken)
        .catch((error: unknown) => {
          this.logger.warn(
            `Không thể nhả lock phiên ${sessionId}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        });
    }
  }

  private async processChat(
    sessionId: string,
    message: string,
    language: ChatLanguage,
  ): Promise<ChatResponseDto> {
    const startedAt = Date.now();
    const session = await this.sessionService.get(sessionId);

    const planStartedAt = Date.now();
    const plan = await this.planner.plan({
      message,
      history: selectHistoryWindow(
        session.history,
        PLANNER_HISTORY_MAX_MESSAGES,
        PLANNER_HISTORY_MAX_TOKENS,
      ),
      state: session.state,
      language,
    });
    const planMs = Date.now() - planStartedAt;

    const execStartedAt = Date.now();
    const outcome = plan.clarification
      ? { results: [], toolsUsed: [], hadErrors: false }
      : await this.executor.execute(plan.subQueries, {
          sessionId,
          state: session.state,
          language,
        });
    const execMs = Date.now() - execStartedAt;

    const recommendations = buildRecommendationCards(outcome.results);

    const synthStartedAt = Date.now();
    let reply: string;
    let synthesizerDegraded = false;

    try {
      reply = await this.synthesizer.synthesize({
        message,
        history: selectHistoryWindow(
          session.history,
          SYNTHESIZER_HISTORY_MAX_MESSAGES,
          SYNTHESIZER_HISTORY_MAX_TOKENS,
        ),
        state: session.state,
        clarification: plan.clarification,
        toolResults: outcome.results,
        degraded: plan.degraded || outcome.hadErrors,
        language,
      });
    } catch (error) {
      this.logger.error(
        `Synthesizer thất bại: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack : undefined,
      );

      if (plan.clarification) {
        // Clarification đã có sẵn câu hỏi an toàn → vẫn trả lời được.
        reply = plan.clarification.question;
        synthesizerDegraded = true;
      } else {
        throw new ServiceUnavailableException(CHATBOT_MESSAGES.unavailable);
      }
    }

    const nextSession = this.buildNextSession(session, message, reply, plan, outcome);

    await this.sessionService.save(sessionId, nextSession);

    const degraded = plan.degraded || outcome.hadErrors || synthesizerDegraded;

    // Log vận hành: chỉ metadata, không log nội dung tin nhắn / khóa API.
    this.logger.log(
      `Chat xong: session=${sessionId} sub_queries=${plan.subQueries.length} tools=[${outcome.toolsUsed.join(
        ',',
      )}] results=${outcome.results.length} cards=${recommendations.length} plan=${planMs}ms exec=${execMs}ms synth=${
        Date.now() - synthStartedAt
      }ms total=${Date.now() - startedAt}ms degraded=${degraded}`,
    );

    return {
      session_id: sessionId,
      reply,
      recommendations,
      meta: {
        tools_used: outcome.toolsUsed,
        degraded,
      },
    };
  }

  private buildNextSession(
    session: ChatSession,
    message: string,
    reply: string,
    plan: PlannerResult,
    outcome: QueryExecutionOutcome,
  ): ChatSession {
    return {
      version: CHATBOT_SESSION_VERSION,
      history: appendHistoryTurn(session.history, message, reply),
      state: updateSessionState(session.state, {
        clarification: plan.clarification,
        results: outcome.results,
      }),
    };
  }

  private isEnabled(): boolean {
    const raw = this.config.get<string>('CHATBOT_ENABLED');

    if (raw === undefined || raw === null || raw.trim() === '') {
      return true;
    }

    return !['false', '0', 'off', 'no'].includes(raw.trim().toLowerCase());
  }
}
