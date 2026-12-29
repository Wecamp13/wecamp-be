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
import { localizeChatText } from '../../utils/language.util.js';
import {
  resolveClinic,
  toClinicSummary,
  type ClinicSummary,
} from './clinic-lookup.util.js';

export const GetClinicDetailsArgsSchema = z.object({
  clinic_id: z.string().nullish(),
  clinic_name: z.string().nullish(),
});

export type GetClinicDetailsArgs = z.infer<typeof GetClinicDetailsArgsSchema>;

export const GET_CLINIC_DETAILS_DESCRIPTION =
  'Lấy thông tin chi tiết (mô tả, địa chỉ, thành phố, điện thoại, email, logo) của MỘT phòng khám theo clinic_id hoặc clinic_name. Dùng khi hỏi địa chỉ, số điện thoại, email, thông tin liên hệ của một phòng khám cụ thể.';

const TOOL_NAME = 'get_clinic_details' as const;

@Injectable()
export class GetClinicDetailsTool implements ChatbotTool<
  GetClinicDetailsArgs,
  ClinicSummary
> {
  readonly name = TOOL_NAME;
  readonly description = GET_CLINIC_DETAILS_DESCRIPTION;
  readonly argsSchema = GetClinicDetailsArgsSchema;
  private readonly logger = new Logger(GetClinicDetailsTool.name);

  constructor(private readonly clinicsService: ClinicsService) {}

  async execute(
    args: GetClinicDetailsArgs,
    context: ToolContext,
  ): Promise<ToolResult<ClinicSummary>> {
    if (!args.clinic_id?.trim() && !args.clinic_name?.trim()) {
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Cần cung cấp clinic_id hoặc clinic_name để lấy thông tin phòng khám.',
          'Please provide clinic_id or clinic_name to get clinic details.',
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

      return okResult(TOOL_NAME, toClinicSummary(clinic));
    } catch (error) {
      this.logger.error(
        `get_clinic_details failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return failResult(
        TOOL_NAME,
        localizeChatText(
          context.language,
          'Không thể lấy thông tin phòng khám lúc này.',
          'Unable to get clinic details right now.',
        ),
      );
    }
  }
}
