import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  ClinicRecommendationService,
  type ClinicRecommendationResult,
  type Species,
} from '../../recommendation/clinic-recommendation.service.js';
import {
  getChatLanguage,
  localizeChatText,
} from '../../utils/language.util.js';
import {
  failResult,
  okResult,
  type ChatbotTool,
  type ToolContext,
  type ToolResult,
} from '../tool.types.js';

export const RecommendClinicsArgsSchema = z.object({
  symptoms: z.array(z.string()),
  city: z.string().nullish(),
  species: z.enum(['dog', 'cat', 'other', 'unknown']).nullish(),
});

export type RecommendClinicsArgs = z.infer<typeof RecommendClinicsArgsSchema>;

export const RECOMMEND_CLINICS_DESCRIPTION =
  'Gợi ý phòng khám phù hợp nhất với triệu chứng của thú cưng. Truyền symptoms là MẢNG các triệu chứng đã tách khỏi câu hỏi (vd. ["nôn", "bỏ ăn"]), city nếu người dùng nêu thành phố, species nếu rõ loài (dog/cat/other/unknown). So khớp trực tiếp với tên/mô tả phòng khám và tên/mô tả/triệu chứng phù hợp của dịch vụ. Trả về phòng khám + dịch vụ phù hợp kèm mô tả/triệu chứng + lý do + cảnh báo cấp cứu nếu có + thành phố/dịch vụ hiện có khi không khớp. Dùng khi người dùng mô tả triệu chứng/bệnh và muốn biết nên đưa thú cưng đến phòng khám nào.';

const TOOL_NAME = 'recommend_clinics' as const;

@Injectable()
export class RecommendClinicsTool implements ChatbotTool<
  RecommendClinicsArgs,
  ClinicRecommendationResult
> {
  readonly name = TOOL_NAME;
  readonly description = RECOMMEND_CLINICS_DESCRIPTION;
  readonly argsSchema = RecommendClinicsArgsSchema;
  private readonly logger = new Logger(RecommendClinicsTool.name);

  constructor(
    private readonly clinicRecommendationService: ClinicRecommendationService,
  ) {}

  async execute(
    args: RecommendClinicsArgs,
    context: ToolContext,
  ): Promise<ToolResult<ClinicRecommendationResult>> {
    try {
      const result = await this.clinicRecommendationService.recommend(
        {
          symptoms: args.symptoms ?? [],
          city: args.city?.trim() || null,
          species: (args.species ?? null) as Species | null,
        },
        { language: getChatLanguage(context.language) },
      );

      return okResult(TOOL_NAME, result);
    } catch (error) {
      this.logger.error(
        `recommend_clinics failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Không thể gợi ý phòng khám lúc này.',
          'Unable to recommend clinics right now.',
        ),
      );
    }
  }
}
