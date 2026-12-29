import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  ClinicServicesService,
  type ActiveServiceSearchItem,
} from '../../../clinic-services/clinic-services.service.js';
import {
  failResult,
  okResult,
  type ChatbotTool,
  type ToolContext,
  type ToolResult,
} from '../tool.types.js';
import { localizeChatText } from '../../utils/language.util.js';

export const SearchServicesArgsSchema = z.object({
  keyword: z.string().trim().min(1),
  city: z.string().nullish(),
});

export type SearchServicesArgs = z.infer<typeof SearchServicesArgsSchema>;

export interface SearchServicesData {
  items: ActiveServiceSearchItem[];
  total: number;
  filters: { keyword: string; city: string | null };
}

export const SEARCH_SERVICES_DESCRIPTION =
  'Tìm dịch vụ đang hoạt động theo từ khoá khớp trực tiếp với tên/mô tả/triệu chứng phù hợp của dịch vụ và tên/mô tả phòng khám (keyword), có thể lọc theo thành phố (city). Không có alias/ontology: chỉ khớp từ có trong dữ liệu tên/mô tả/triệu chứng. Trả kèm mô tả, triệu chứng phù hợp (nếu có), giá, thời gian và phòng khám cung cấp. Dùng khi hỏi giá dịch vụ, phòng nào có dịch vụ X, dịch vụ ở thành phố nào.';

const TOOL_NAME = 'search_services' as const;
const SEARCH_LIMIT = 20;

@Injectable()
export class SearchServicesTool implements ChatbotTool<
  SearchServicesArgs,
  SearchServicesData
> {
  readonly name = TOOL_NAME;
  readonly description = SEARCH_SERVICES_DESCRIPTION;
  readonly argsSchema = SearchServicesArgsSchema;
  private readonly logger = new Logger(SearchServicesTool.name);

  constructor(private readonly clinicServicesService: ClinicServicesService) {}

  async execute(
    args: SearchServicesArgs,
    context: ToolContext,
  ): Promise<ToolResult<SearchServicesData>> {
    const keyword = args.keyword.trim();
    const city = args.city?.trim() || null;

    if (!keyword) {
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Cần từ khoá dịch vụ để tìm kiếm.',
          'A service keyword is required to search.',
        ),
      );
    }

    try {
      const items = await this.clinicServicesService.searchActiveServices({
        keyword,
        city: city ?? undefined,
        limit: SEARCH_LIMIT,
      });

      return okResult(TOOL_NAME, {
        items,
        total: items.length,
        filters: { keyword, city },
      });
    } catch (error) {
      this.logger.error(
        `search_services failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Không thể tìm dịch vụ lúc này.',
          'Unable to search for services right now.',
        ),
      );
    }
  }
}
