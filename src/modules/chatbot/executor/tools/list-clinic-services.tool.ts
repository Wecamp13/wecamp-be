import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ClinicServicesService } from '../../../clinic-services/clinic-services.service.js';
import { ClinicsService } from '../../../clinics/clinics.service.js';
import {
  failResult,
  okResult,
  type ChatbotTool,
  type ToolContext,
  type ToolResult,
} from '../tool.types.js';
import { localizeChatText } from '../../utils/language.util.js';
import {
  resolveClinic,
  toClinicSummary,
  type ClinicSummary,
} from './clinic-lookup.util.js';

export const ListClinicServicesArgsSchema = z.object({
  clinic_id: z.string().nullish(),
  clinic_name: z.string().nullish(),
});

export type ListClinicServicesArgs = z.infer<typeof ListClinicServicesArgsSchema>;

export interface ListedClinicService {
  id: string;
  name: string;
  description: string | null;
  symptoms: string | null;
  price: number;
  duration_minutes: number;
}

export interface ListClinicServicesData {
  clinic: ClinicSummary;
  items: ListedClinicService[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export const LIST_CLINIC_SERVICES_DESCRIPTION =
  'Liệt kê các dịch vụ đang hoạt động của MỘT phòng khám cụ thể (theo clinic_id hoặc clinic_name), kèm mô tả, triệu chứng phù hợp (nếu có), giá và thời gian thực hiện. Dùng khi hỏi "phòng khám X có những dịch vụ gì", "bảng giá dịch vụ của phòng khám X". Tối đa 100 dịch vụ.';

const TOOL_NAME = 'list_clinic_services' as const;
const SERVICES_LIMIT = 100;

@Injectable()
export class ListClinicServicesTool implements ChatbotTool<
  ListClinicServicesArgs,
  ListClinicServicesData
> {
  readonly name = TOOL_NAME;
  readonly description = LIST_CLINIC_SERVICES_DESCRIPTION;
  readonly argsSchema = ListClinicServicesArgsSchema;
  private readonly logger = new Logger(ListClinicServicesTool.name);

  constructor(
    private readonly clinicsService: ClinicsService,
    private readonly clinicServicesService: ClinicServicesService,
  ) {}

  async execute(
    args: ListClinicServicesArgs,
    context: ToolContext,
  ): Promise<ToolResult<ListClinicServicesData>> {
    if (!args.clinic_id?.trim() && !args.clinic_name?.trim()) {
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Cần cung cấp clinic_id hoặc clinic_name để liệt kê dịch vụ.',
          'Please provide clinic_id or clinic_name to list services.',
        ),
      );
    }

    try {
      const clinic = await resolveClinic(this.clinicsService, args);

      if (!clinic) {
        const requested = args.clinic_name?.trim() || args.clinic_id?.trim() || '';
        return failResult(
          TOOL_NAME,
          localizeChatText(
            context.language,
            `Không tìm thấy phòng khám đang hoạt động nào khớp "${requested}".`,
            `No active clinic found matching "${requested}".`,
          ),
        );
      }

      const services = await this.clinicServicesService.findActiveByClinic(
        clinic.id,
        { page: 1, limit: SERVICES_LIMIT },
        undefined,
      );

      return okResult(TOOL_NAME, {
        clinic: toClinicSummary(clinic),
        items: services.items.map((service) => ({
          id: service.id,
          name: service.name,
          description: service.description ?? null,
          symptoms: service.symptoms ?? null,
          price: Number(service.price),
          duration_minutes: service.duration_minutes,
        })),
        total: services.meta.total,
        page: services.meta.page,
        limit: services.meta.limit,
        total_pages: services.meta.total_pages,
      });
    } catch (error) {
      this.logger.error(
        `list_clinic_services failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Không thể lấy danh sách dịch vụ lúc này.',
          'Unable to list services right now.',
        ),
      );
    }
  }
}
