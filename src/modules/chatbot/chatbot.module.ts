import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AiModule } from '@nestjs/ai';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicServicesModule } from '../clinic-services/clinic-services.module.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { ClinicsModule } from '../clinics/clinics.module.js';
import {
  createChatbotAiOptions,
  createChatbotThrottlerOptions,
} from './chatbot-ai.config.js';
import { ChatbotController } from './chatbot.controller.js';
import { ChatbotService } from './chatbot.service.js';
import { QueryExecutorService } from './executor/query-executor.service.js';
import { ToolRegistry } from './executor/tool.registry.js';
import { GetClinicDetailsTool } from './executor/tools/get-clinic-details.tool.js';
import { ListClinicServicesTool } from './executor/tools/list-clinic-services.tool.js';
import { RecommendClinicsTool } from './executor/tools/recommend-clinics.tool.js';
import { SearchClinicsTool } from './executor/tools/search-clinics.tool.js';
import { SearchServicesTool } from './executor/tools/search-services.tool.js';
import { PlannerService } from './planner/planner.service.js';
import { ClinicRecommendationService } from './recommendation/clinic-recommendation.service.js';
import { ChatSessionService } from './session/chat-session.service.js';
import { SynthesizerService } from './synthesizer/synthesizer.service.js';

/**
 * Module trợ lý ảo phòng khám thú y:
 * Planner (Groq structured output) → QueryExecutor (allowlist + Zod, chạy song
 * song) → 5 tool (mỗi tool gọi service riêng) → Synthesizer (Groq) → response.
 *
 * Dữ liệu phòng khám/dịch vụ là chỉ đọc; gợi ý/tìm kiếm so khớp trực tiếp
 * theo tên + mô tả phòng khám/dịch vụ, không dùng bảng kiến thức/ontology.
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([ClinicEntity, ClinicServiceEntity]),
    ClinicsModule,
    ClinicServicesModule,
    AiModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: createChatbotAiOptions,
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: createChatbotThrottlerOptions,
    }),
  ],
  controllers: [ChatbotController],
  providers: [
    ChatSessionService,
    ClinicRecommendationService,
    SearchClinicsTool,
    GetClinicDetailsTool,
    ListClinicServicesTool,
    SearchServicesTool,
    RecommendClinicsTool,
    ToolRegistry,
    QueryExecutorService,
    PlannerService,
    SynthesizerService,
    ChatbotService,
  ],
  exports: [ChatbotService],
})
export class ChatbotModule {}
