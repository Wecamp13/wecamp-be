import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ClinicsService } from '../../../clinics/clinics.service.js';
import {
  failResult,
  okResult,
  type ChatbotTool,
  type ToolContext,
  type ToolResult,
} from '../tool.types.js';
import { citiesMatch } from '../../utils/city.util.js';
import { localizeChatText } from '../../utils/language.util.js';
import {
  toClinicSummary,
  type ClinicSummary,
} from './clinic-lookup.util.js';

export const SearchClinicsArgsSchema = z.object({
  name: z.string().nullish(),
  city: z.string().nullish(),
});

export type SearchClinicsArgs = z.infer<typeof SearchClinicsArgsSchema>;

export interface SearchClinicsData {
  items: ClinicSummary[];
  total: number;
  /** Các thành phố hiện có để trả lời thật khi thành phố yêu cầu không khớp. */
  available_cities: string[];
  filters: { name: string | null; city: string | null };
}

export const SEARCH_CLINICS_DESCRIPTION =
  'Tìm phòng khám đang hoạt động theo tên gần đúng (name) và/hoặc thành phố (city; hỗ trợ TP.HCM/Sài Gòn/Hà Nội...). Dùng khi người dùng hỏi danh sách phòng khám, phòng khám ở một thành phố, hoặc tìm phòng khám theo tên. Trả tối đa 10 phòng khám kèm địa chỉ, thành phố, điện thoại, email, logo.';

const TOOL_NAME = 'search_clinics' as const;
const RESULT_LIMIT = 10;

@Injectable()
export class SearchClinicsTool implements ChatbotTool<SearchClinicsArgs, SearchClinicsData> {
  readonly name = TOOL_NAME;
  readonly description = SEARCH_CLINICS_DESCRIPTION;
  readonly argsSchema = SearchClinicsArgsSchema;
  private readonly logger = new Logger(SearchClinicsTool.name);

  constructor(private readonly clinicsService: ClinicsService) {}

  async execute(
    args: SearchClinicsArgs,
    context: ToolContext,
  ): Promise<ToolResult<SearchClinicsData>> {
    const name = args.name?.trim() || null;
    const city = args.city?.trim() || null;

    try {
      // Lấy toàn bộ clinic active (dữ liệu nhỏ; limit -1 = không phân trang) để
      // lọc thành phố bằng alias bỏ dấu (TP.HCM ↔ Ho Chi Minh City) thay vì ILIKE.
      const all = await this.clinicsService.findAll(
        {
          page: 1,
          limit: -1,
          sort_by: 'name',
          sort_order: 'ASC',
          ...(name ? { name } : {}),
        },
        undefined,
      );

      const allItems = all.items.map(toClinicSummary);
      const filtered = city
        ? allItems.filter((clinic) => citiesMatch(clinic.city, city))
        : allItems;

      return okResult(TOOL_NAME, {
        items: filtered.slice(0, RESULT_LIMIT),
        total: filtered.length,
        available_cities: Array.from(
          new Set(
            allItems
              .map((clinic) => clinic.city?.trim() ?? '')
              .filter((value) => value.length > 0),
          ),
        ).sort((left, right) => left.localeCompare(right, 'vi')),
        filters: { name, city },
      });
    } catch (error) {
      this.logger.error(
        `search_clinics failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Không thể tìm phòng khám lúc này.',
          'Unable to search for clinics right now.',
        ),
      );
    }
  }
}
